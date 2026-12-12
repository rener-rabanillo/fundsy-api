import knex from '../config/database.js';
import * as syncModel from '../models/sync.model.js';
import { ENTITY_TYPES, applyOperation, loadRecords } from './syncEntity.service.js';
import { HttpError, unauthorized, conflict, unprocessable, fromPostgresError } from '../utils/http.error.js';

// The sync protocol: .claude/rules/sync.md.

const MAX_OPERATIONS = 100; // the app's SyncService.batchSize
const DEFAULT_PULL_LIMIT = 500;
const MAX_PULL_LIMIT = 1000;
const OPERATION_TYPES = ['insert', 'update', 'delete'];
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * @callback RecordChange
 * @param {string} entityType sync entity type ('account', 'category', 'transaction', 'profile'…)
 * @param {string} entityId
 * @param {'upsert' | 'delete'} operation
 * @param {number} version the entity's version after the change (for a delete: the deleted version + 1)
 * @param {import('knex').Knex.Transaction} [db] the executor to write with: the transaction by default, or a
 *   savepoint inside it (a push applies each operation in its own savepoint)
 * @returns {Promise<void>}
 */

/**
 * The one write path for synced data. Runs `work` in a transaction that holds the user's row lock, and gives it
 * `recordChange`, which hands out the next change number and records it in sync_changes. Every write to a synced
 * table must happen inside `work` and be followed by `recordChange`, or the user's other devices never see it.
 *
 * @template T
 * @param {string} userId
 * @param {(trx: import('knex').Knex.Transaction, recordChange: RecordChange) => Promise<T>} work
 * @returns {Promise<T>}
 */
const writeForUser = async (userId, work) =>
	knex.transaction(async (trx) => {
		const startSeq = await syncModel.lockUser(userId, trx);
		if (startSeq === null) {
			throw unauthorized('USER_NOT_FOUND', 'The user no longer exists.');
		}

		let seq = startSeq;
		// A change recorded in a savepoint that is then rolled back leaves a gap in the numbers. Pulls only compare
		// with `>`, so gaps are harmless.
		const recordChange = async (entityType, entityId, operation, version, db = trx) => {
			seq += 1;
			await syncModel.recordChange(userId, { entity_type: entityType, entity_id: entityId, operation, version, seq }, db);
		};

		const result = await work(trx, recordChange);
		if (seq !== startSeq) {
			await syncModel.saveSeq(userId, seq, trx);
		}
		return result;
	});

const isUuid = (value) => typeof value === 'string' && UUID_PATTERN.test(value);

const invalidOperation = (index, field) => unprocessable('INVALID_OPERATION', `Operation ${index} has an invalid ${field}.`, { index, field });

/**
 * Checks the shape of one pushed operation (a malformed operation is a client bug, so it rejects the whole request)
 * and normalizes it: lower-cased ids, the payload parsed when the client sent the outbox's JSON string.
 */
const parseOperation = (operation, index) => {
	if (operation === null || typeof operation !== 'object' || Array.isArray(operation)) {
		throw invalidOperation(index, 'operation');
	}
	const { operation_id: operationId, operation_type: type, entity_type: entityType, entity_id: entityId, base_version: baseVersion } = operation;
	if (!isUuid(operationId)) {
		throw invalidOperation(index, 'operation_id');
	}
	if (!OPERATION_TYPES.includes(type)) {
		throw invalidOperation(index, 'operation_type');
	}
	if (!ENTITY_TYPES.includes(entityType)) {
		throw invalidOperation(index, 'entity_type');
	}
	if (!isUuid(entityId)) {
		throw invalidOperation(index, 'entity_id');
	}
	if (!Number.isSafeInteger(baseVersion) || baseVersion < 0) {
		throw invalidOperation(index, 'base_version');
	}
	let payload = operation.payload ?? null;
	if (typeof payload === 'string') {
		try {
			payload = JSON.parse(payload);
		} catch {
			throw invalidOperation(index, 'payload');
		}
	}
	if (type === 'delete') {
		payload = null;
	} else if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
		throw invalidOperation(index, 'payload');
	}
	return { operation_id: operationId.toLowerCase(), operation_type: type, entity_type: entityType, entity_id: entityId.toLowerCase(), base_version: baseVersion, payload };
};

/**
 * Applies a batch of outbox operations, in order, in one transaction holding the user's lock. Each operation runs
 * in its own savepoint, so one that fails is rolled back alone. Returns one result per operation, in request order.
 *
 * @param {string} userId
 * @param {{ operations?: unknown }} body
 * @returns {Promise<{ results: object[] }>}
 */
const push = async (userId, body) => {
	if (body === null || typeof body !== 'object' || !Array.isArray(body.operations)) {
		throw unprocessable('INVALID_OPERATION', 'The body must be { operations: [...] }.');
	}
	if (body.operations.length > MAX_OPERATIONS) {
		throw unprocessable('TOO_MANY_OPERATIONS', `Send at most ${MAX_OPERATIONS} operations per request.`);
	}
	const operations = body.operations.map(parseOperation);

	const results = await writeForUser(userId, async (trx, recordChange) => {
		const processed = await syncModel.findProcessedOperations(
			userId,
			operations.map((operation) => operation.operation_id),
			trx
		);
		const batchResults = [];
		for (const operation of operations) {
			if (processed.has(operation.operation_id)) {
				// Already applied by an earlier (retried) push: report it without applying it again.
				const change = await syncModel.findChange(userId, operation.entity_type, operation.entity_id, trx);
				batchResults.push({ operation_id: operation.operation_id, outcome: 'accepted', version: change?.version ?? null });
				continue;
			}
			let result;
			try {
				result = await trx.transaction(async (savepoint) => {
					const outcome = await applyOperation(userId, operation, savepoint, recordChange);
					if (outcome.outcome === 'accepted') {
						await syncModel.insertOperation(userId, operation.operation_id, savepoint);
					}
					return outcome;
				});
			} catch (error) {
				const known = error instanceof HttpError ? error : fromPostgresError(error);
				if (!known) {
					throw error;
				}
				// The stable code, plus the database rule that failed when there is one. Never the payload or SQL.
				result = { outcome: 'failed', code: known.code, ...(known.details?.constraint ? { constraint: known.details.constraint } : {}) };
			}
			if (result.outcome === 'accepted') {
				processed.add(operation.operation_id);
			}
			batchResults.push({ operation_id: operation.operation_id, ...result });
		}
		return batchResults;
	});
	return { results };
};

const parseCount = (value, name, fallback) => {
	if (value === undefined) {
		return fallback;
	}
	const number = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
	if (!Number.isSafeInteger(number)) {
		throw unprocessable(`INVALID_${name.toUpperCase()}`, `${name} must be a non-negative integer.`);
	}
	return number;
};

/**
 * The changes after `since`, oldest first, with the current record of each upsert. Read in one REPEATABLE READ
 * snapshot, so the change index and the records agree.
 *
 * @param {string} userId
 * @param {{ since?: string, limit?: string }} query
 * @returns {Promise<{ changes: object[], cursor: number, has_more: boolean }>}
 */
const pull = async (userId, { since, limit } = {}) => {
	const sinceSeq = parseCount(since, 'since', 0);
	const pageSize = parseCount(limit, 'limit', DEFAULT_PULL_LIMIT);
	if (pageSize < 1 || pageSize > MAX_PULL_LIMIT) {
		throw unprocessable('INVALID_LIMIT', `limit must be between 1 and ${MAX_PULL_LIMIT}.`);
	}

	return knex.transaction(
		async (trx) => {
			const lastSeq = await syncModel.findSeq(userId, trx);
			if (lastSeq === null) {
				throw unauthorized('USER_NOT_FOUND', 'The user no longer exists.');
			}
			// A cursor the server never handed out (e.g. after the server's data was restored from a backup): the
			// device must start over from 0, or it would silently miss changes.
			if (sinceSeq > lastSeq) {
				throw conflict('RESYNC_REQUIRED', 'The cursor is ahead of the server. Pull again from since=0.');
			}

			const rows = await syncModel.findChangesSince(userId, sinceSeq, pageSize + 1, trx);
			const page = rows.slice(0, pageSize);

			const idsByType = new Map();
			for (const row of page) {
				if (row.operation === 'upsert') {
					idsByType.set(row.entity_type, [...(idsByType.get(row.entity_type) ?? []), row.entity_id]);
				}
			}
			const recordsByType = new Map();
			for (const [entityType, ids] of idsByType) {
				recordsByType.set(entityType, await loadRecords(userId, entityType, ids, trx));
			}

			const changes = page.map((row) => {
				const record = row.operation === 'upsert' ? (recordsByType.get(row.entity_type).get(row.entity_id) ?? null) : null;
				// An upsert whose row is gone was removed without a tombstone (only a cascade could do that): report the
				// delete rather than a record that doesn't exist.
				const operation = row.operation === 'upsert' && !record ? 'delete' : row.operation;
				return { seq: row.seq, entity_type: row.entity_type, entity_id: row.entity_id, operation, version: row.version, record };
			});
			return { changes, cursor: page.length > 0 ? page[page.length - 1].seq : sinceSeq, has_more: rows.length > pageSize };
		},
		{ isolationLevel: 'repeatable read', readOnly: true }
	);
};

export { writeForUser, push, pull };
