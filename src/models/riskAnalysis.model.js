import knex from '../config/database.js';

// Finished risk analyses (server-only, never synced): the response the app received, keyed by the hash of the
// engine input and the language, so asking again with the same data returns the same explanation.

/** The stored result for this input and language, or null. */
const findByInput = async (userId, inputHash, language, db = knex) => {
	const row = await db('risk_analyses').where({ user_id: userId, input_hash: inputHash, language }).first('result');
	return row?.result ?? null;
};

/** The user's newest result, or null. */
const findLatest = async (userId, db = knex) => {
	const row = await db('risk_analyses')
		.where({ user_id: userId })
		.orderBy([
			{ column: 'created_at', order: 'desc' },
			{ column: 'id', order: 'desc' }
		])
		.first('result');
	return row?.result ?? null;
};

/**
 * Saves a result. A concurrent run that saved the same input first wins (same numbers; its text is kept).
 *
 * @param {{ id: string, user_id: string, input_hash: string, language: string, engine_version: string, result: object }} entry
 */
const insert = async (entry, db = knex) =>
	db('risk_analyses')
		.insert({ ...entry, result: JSON.stringify(entry.result) })
		.onConflict(['user_id', 'input_hash', 'language'])
		.ignore();

/** Deletes results older than `days`. For the maintenance job. */
const removeOld = async (days, db = knex) =>
	db('risk_analyses')
		.where('created_at', '<', knex.raw('now() - make_interval(days => ?)', [days]))
		.del();

export { findByInput, findLatest, insert, removeOld };
