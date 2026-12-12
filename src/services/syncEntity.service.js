import * as accountModel from '../models/account.model.js';
import * as categoryModel from '../models/category.model.js';
import * as budgetAllocationModel from '../models/budgetAllocation.model.js';
import * as goalModel from '../models/goal.model.js';
import * as transactionModel from '../models/transaction.model.js';
import * as transferModel from '../models/transfer.model.js';
import * as scheduledTransactionModel from '../models/scheduledTransaction.model.js';
import * as reminderModel from '../models/reminder.model.js';
import * as preferencesModel from '../models/preferences.model.js';
import * as userModel from '../models/user.model.js';
import * as syncModel from '../models/sync.model.js';
import { checkName } from '../utils/input.handler.js';
import { unprocessable } from '../utils/http.error.js';

// How one pushed operation is applied to each entity type, and how pulled records are loaded. The version rules
// are in .claude/rules/sync.md → Version rules.

/**
 * Entities stored in their own tables, keyed by (user_id, id).
 *
 * `dependants`: synced rows the database deletes along with the record (ON DELETE CASCADE). They are deleted
 * explicitly first, so each gets a tombstone and the change index never lists a row that no longer exists.
 * `fingerprints`: columns that identify an automated or imported row; inserting a row that already exists with
 * the same fingerprint means another device created the same row, which counts as accepted.
 */
const TABLE_ENTITIES = {
	account: {
		model: accountModel,
		dependants: [{ model: scheduledTransactionModel, entityType: 'scheduled_transaction', columns: ['source_account_id', 'destination_account_id'] }]
	},
	category: {
		model: categoryModel,
		dependants: [{ model: budgetAllocationModel, entityType: 'budget_allocation', columns: ['category_id'] }]
	},
	budget_allocation: { model: budgetAllocationModel },
	goal: { model: goalModel },
	transaction: {
		model: transactionModel,
		fingerprints: ['automation_fingerprint', 'import_fingerprint'],
		dependants: [{ model: transferModel, entityType: 'transfer', columns: ['source_transaction_id', 'destination_transaction_id'] }]
	},
	transfer: { model: transferModel },
	scheduled_transaction: { model: scheduledTransactionModel },
	reminder: { model: reminderModel }
};

/** Same list as check_sync_changes_entity_type. */
const ENTITY_TYPES = [...Object.keys(TABLE_ENTITIES), 'profile', 'preferences'];

const accepted = (version) => ({ outcome: 'accepted', version });
const conflicted = (version, record) => ({ outcome: 'conflict', version, record });
const failed = (code) => ({ outcome: 'failed', code });

const invalidPayload = (field) => unprocessable('INVALID_PAYLOAD', `Invalid value for ${field}.`);

/** The version a payload states (the device bumps it on every edit). Missing means 0. */
const payloadVersion = (payload) => {
	if (payload.version === undefined || payload.version === null) {
		return 0;
	}
	if (!Number.isSafeInteger(payload.version) || payload.version < 0) {
		throw invalidPayload('version');
	}
	return payload.version;
};

/** The app's `profile` row: the users columns it mirrors. */
const toProfileRecord = (user) => (user ? { id: user.id, name: user.name, email: user.email, version: user.version, created_at: user.created_at, updated_at: user.updated_at } : null);

/**
 * insert / update / delete of a table entity, under the version rules.
 *
 * @param {string} userId
 * @param {{ operation_type: string, entity_type: string, entity_id: string, base_version: number, payload: object | null }} operation
 * @param {import('knex').Knex.Transaction} db the operation's savepoint
 * @param {Function} recordChange from writeForUser
 */
const applyTableOperation = async (userId, operation, db, recordChange) => {
	const { operation_type: type, entity_type: entityType, entity_id: id, base_version: baseVersion, payload } = operation;
	const { model, dependants = [], fingerprints = [] } = TABLE_ENTITIES[entityType];
	const current = await model.findById(userId, id, db);

	if (type === 'delete') {
		if (!current) {
			const change = await syncModel.findChange(userId, entityType, id, db);
			return accepted(change?.version ?? null);
		}
		if (current.version !== baseVersion) {
			return conflicted(current.version, current);
		}
		for (const dependant of dependants) {
			for (const column of dependant.columns) {
				for (const record of await dependant.model.findWhere(userId, { [column]: id }, db)) {
					await dependant.model.remove(userId, record.id, db);
					await recordChange(dependant.entityType, record.id, 'delete', record.version + 1, db);
				}
			}
		}
		await model.remove(userId, id, db);
		await recordChange(entityType, id, 'delete', baseVersion + 1, db);
		return accepted(baseVersion + 1);
	}

	const version = payloadVersion(payload);
	let written;
	if (type === 'insert') {
		if (!current) {
			written = await model.insert(userId, { ...payload, id, version }, db);
		} else if (fingerprints.some((column) => current[column] != null && current[column] === payload[column])) {
			return accepted(current.version);
		} else if (current.version === 0) {
			// Created on two devices with the same deterministic id (e.g. a default category): the later one wins.
			written = await model.update(userId, id, { ...current, ...payload, id, version }, db);
		} else {
			return conflicted(current.version, current);
		}
	} else {
		if (!current) {
			const change = await syncModel.findChange(userId, entityType, id, db);
			// Deleted on another device → conflict with no record. Never seen → its insert may still be on the way.
			return change?.operation === 'delete' ? conflicted(change.version, null) : failed('NOT_FOUND');
		}
		if (current.version !== baseVersion) {
			return conflicted(current.version, current);
		}
		// The app merges a delete followed by a re-insert into one update that keeps the delete's base version, with
		// the new row's (lower) version in the payload. The stored version must still move forward.
		written = await model.update(userId, id, { ...current, ...payload, id, version: Math.max(version, baseVersion + 1) }, db);
	}
	await recordChange(entityType, id, 'upsert', written.version, db);
	return accepted(written.version);
};

/** `profile` = the users row. Only `name` syncs (email changes go through PATCH /user/email); it can't be deleted. */
const applyProfileOperation = async (userId, operation, db, recordChange) => {
	const { operation_type: type, entity_id: id, base_version: baseVersion, payload } = operation;
	if (id !== userId) {
		return failed('NOT_FOUND');
	}
	if (type === 'delete') {
		return failed('NOT_SUPPORTED');
	}
	if (!checkName(payload.name)) {
		throw invalidPayload('name');
	}
	const version = payloadVersion(payload);
	const current = toProfileRecord(await userModel.findProfile(userId, db));
	// The app creates its profile row with version 0: an insert is accepted while the server's profile is unchanged.
	const expected = type === 'insert' ? 0 : baseVersion;
	if (current.version !== expected) {
		return conflicted(current.version, current);
	}
	const profile = await userModel.updateProfile(userId, { name: payload.name.trim(), version: type === 'insert' ? version : Math.max(version, baseVersion + 1) }, db);
	await recordChange('profile', userId, 'upsert', profile.version, db);
	return accepted(profile.version);
};

/** `preferences`: last writer wins (the app always sends base_version 0); the server bumps the version. */
const applyPreferencesOperation = async (userId, operation, db, recordChange) => {
	if (operation.entity_id !== userId) {
		return failed('NOT_FOUND');
	}
	if (operation.operation_type === 'delete') {
		return failed('NOT_SUPPORTED');
	}
	const preferences = await preferencesModel.upsert(userId, operation.payload, db);
	await recordChange('preferences', userId, 'upsert', preferences.version, db);
	return accepted(preferences.version);
};

/**
 * Applies one validated operation inside its savepoint. Returns the outcome; throws HttpError (an invalid payload)
 * or a database error, which the caller turns into `failed` after rolling the savepoint back.
 */
const applyOperation = async (userId, operation, db, recordChange) => {
	if (operation.payload && operation.payload.id !== undefined && operation.payload.id !== null) {
		if (typeof operation.payload.id !== 'string' || operation.payload.id.toLowerCase() !== operation.entity_id) {
			throw invalidPayload('id');
		}
	}
	if (operation.entity_type === 'profile') {
		return applyProfileOperation(userId, operation, db, recordChange);
	}
	if (operation.entity_type === 'preferences') {
		return applyPreferencesOperation(userId, operation, db, recordChange);
	}
	return applyTableOperation(userId, operation, db, recordChange);
};

/**
 * Loads the current records of one entity type, one query per call.
 *
 * @returns {Promise<Map<string, object>>} records by entity id (missing ids were deleted since the change was indexed)
 */
const loadRecords = async (userId, entityType, ids, db) => {
	if (entityType === 'profile') {
		const profile = ids.includes(userId) ? toProfileRecord(await userModel.findProfile(userId, db)) : null;
		return new Map(profile ? [[userId, profile]] : []);
	}
	if (entityType === 'preferences') {
		const preferences = ids.includes(userId) ? await preferencesModel.find(userId, db) : null;
		return new Map(preferences ? [[userId, preferences]] : []);
	}
	const records = await TABLE_ENTITIES[entityType].model.findByIds(userId, ids, db);
	return new Map(records.map((record) => [record.id, record]));
};

export { ENTITY_TYPES, applyOperation, loadRecords };
