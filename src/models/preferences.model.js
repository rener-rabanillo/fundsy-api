import knex from '../config/database.js';
import { text, integer, boolean, utc } from './codecs.js';

// The app's SharedPreferences (sync entity `preferences`, entity_id = the profile id = users.id). One row per user,
// keyed by user_id, so this model is hand-written instead of using defineTable.
//
// The payload is { theme, language, currency_code, notifications_enabled }. The app always sends base_version 0,
// so this entity is last-writer-wins: every write is accepted and the server bumps the version itself.
// A user who never pushed preferences has no row; the app keeps its own defaults until then.

const WRITABLE = { theme: text, language: text, currency_code: text, notifications_enabled: boolean };
const COLUMNS = { ...WRITABLE, version: integer, updated_at: utc };
const NAMES = Object.keys(COLUMNS);

/** Wire payload → row. Only the writable keys present in `values` are converted; the rest are ignored. */
const toRow = (values) => {
	const row = {};
	for (const [name, codec] of Object.entries(WRITABLE)) {
		if (values[name] !== undefined) {
			row[name] = codec.parse(values[name], name);
		}
	}
	return row;
};

const toRecord = (row) => (row ? Object.fromEntries(NAMES.map((name) => [name, COLUMNS[name].format(row[name])])) : null);

/** Returns the user's preferences, or null if the user never pushed any. */
const find = async (userId, db = knex) => toRecord(await db('user_preferences').where({ user_id: userId }).first(NAMES));

/**
 * Creates or overwrites the given preferences (keys left out keep their stored value, or the column default on the
 * first write). The version becomes 1 on the first write and goes up by 1 on every later one.
 *
 * @param {string} userId
 * @param {{ theme?: string, language?: string, currency_code?: string, notifications_enabled?: 0 | 1 | boolean }} values
 * @param {import('knex').Knex} [db]
 * @returns {Promise<object>} the stored preferences
 */
const upsert = async (userId, values, db = knex) => {
	const row = toRow(values);
	const [stored] = await db('user_preferences')
		.insert({ ...row, user_id: userId, version: 1, updated_at: knex.fn.now(3) })
		.onConflict('user_id')
		.merge({ ...row, version: knex.raw('user_preferences.version + 1'), updated_at: knex.fn.now(3) })
		.returning(NAMES);
	return toRecord(stored);
};

export { toRecord, find, upsert };
