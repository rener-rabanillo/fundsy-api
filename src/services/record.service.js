import { writeForUser } from './sync.service.js';
import { parseId } from '../models/codecs.js';
import { generateUuid } from '../utils/crypto.handler.js';
import { badRequest, notFound, conflict, unprocessable } from '../utils/http.error.js';

// CRUD for synced entities over REST, with optimistic concurrency: an update or delete states the version it was
// based on, and is refused with 409 `VERSION_CONFLICT` (with the server's current record in `details.record`) if the record has moved on.
//
// The server bumps the version and sets the audit timestamps here. (Sync pushes differ: there the device has
// already bumped them; see .claude/rules/sync.md.)

/** Parses the version an update or delete is based on (body field or query string). */
const parseVersion = (value) => {
	const version = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
	if (!Number.isSafeInteger(version) || version < 0) {
		throw unprocessable('VERSION_REQUIRED', 'The version this change is based on is required.');
	}
	return version;
};

const assertRecord = (values) => {
	if (values === null || typeof values !== 'object' || Array.isArray(values)) {
		throw badRequest('INVALID_BODY', 'The request body must be a JSON object.');
	}
};

/**
 * Deletes dependent records and records a tombstone for each, inside a writeForUser transaction. Use it instead of
 * relying on ON DELETE CASCADE, which would remove synced rows without telling other devices.
 */
const removeRecords = async ({ trx, userId, model, entityType, records, recordChange }) => {
	for (const record of records) {
		await model.remove(userId, record.id, trx);
		await recordChange(entityType, record.id, 'delete', record.version + 1);
	}
};

/**
 * @param {object} options
 * @param {object} options.model a model with findAll, findById, insert, update and remove (see table.model.js)
 * @param {string} options.entityType sync entity type
 * @param {string} options.label name used in messages, e.g. 'Account'
 * @param {(next: object, current: object | null) => void} [options.validate] throws on records the service refuses
 * @param {(context: { trx: import('knex').Knex.Transaction, userId: string, record: object, recordChange: Function }) => Promise<void>} [options.beforeRemove]
 *   deletes or checks dependants before the record is deleted
 */
const createRecordService = ({ model, entityType, label, validate = () => {}, beforeRemove = async () => {} }) => {
	const missing = () => notFound(`${label} not found.`);

	const list = async (userId) => model.findAll(userId);

	const get = async (userId, id) => {
		const record = await model.findById(userId, parseId(id));
		if (!record) {
			throw missing();
		}
		return record;
	};

	/** The client may supply the id (the app makes its own UUIDs); otherwise the server makes a UUID v7. */
	const create = async (userId, values) => {
		assertRecord(values);
		const now = new Date().toISOString();
		const record = { ...values, id: values.id === undefined ? generateUuid() : parseId(values.id), version: 0, created_at: now, updated_at: now };
		validate(record, null);
		return writeForUser(userId, async (trx, recordChange) => {
			const created = await model.insert(userId, record, trx);
			await recordChange(entityType, created.id, 'upsert', created.version);
			return created;
		});
	};

	/** Partial update: fields left out keep their value. `values.version` is the base version. */
	const update = async (userId, id, values) => {
		assertRecord(values);
		const recordId = parseId(id);
		const baseVersion = parseVersion(values.version);
		return writeForUser(userId, async (trx, recordChange) => {
			const current = await model.findById(userId, recordId, trx);
			if (!current) {
				throw missing();
			}
			if (current.version !== baseVersion) {
				throw conflict('VERSION_CONFLICT', `The ${label.toLowerCase()} was changed elsewhere.`, { record: current });
			}
			const next = { ...current, ...values, id: current.id, version: current.version + 1, created_at: current.created_at, updated_at: new Date().toISOString() };
			validate(next, current);
			const updated = await model.update(userId, current.id, next, trx);
			await recordChange(entityType, updated.id, 'upsert', updated.version);
			return updated;
		});
	};

	const remove = async (userId, id, version) => {
		const recordId = parseId(id);
		const baseVersion = parseVersion(version);
		await writeForUser(userId, async (trx, recordChange) => {
			const current = await model.findById(userId, recordId, trx);
			if (!current) {
				throw missing();
			}
			if (current.version !== baseVersion) {
				throw conflict('VERSION_CONFLICT', `The ${label.toLowerCase()} was changed elsewhere.`, { record: current });
			}
			await beforeRemove({ trx, userId, record: current, recordChange });
			await model.remove(userId, current.id, trx);
			await recordChange(entityType, current.id, 'delete', current.version + 1);
		});
	};

	return { list, get, create, update, remove };
};

export { createRecordService, removeRecords, parseVersion };
