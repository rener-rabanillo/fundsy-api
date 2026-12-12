import knex from '../config/database.js';

// Access logs: server-only rows for the Security screen. Never synced, never holding request bodies or IPs.
const COLUMNS = ['id', 'action', 'status', 'user_agent', 'created_at'];

/**
 * @param {{ id: string, user_id: string, session_id: string | null, action: string, status: string, user_agent: string | null }} entry
 * @param {import('knex').Knex} [db]
 */
const insert = async (entry, db = knex) => db('access_logs').insert(entry);

/**
 * The user's newest entries first. `before` (an entry id, UUID v7) pages back in time.
 *
 * @returns {Promise<Array<{ id: string, action: string, status: string, user_agent: string | null, created_at: string }>>}
 */
const findForUser = async (userId, { limit, before }, db = knex) => {
	const query = db('access_logs')
		.where({ user_id: userId })
		.orderBy([
			{ column: 'created_at', order: 'desc' },
			{ column: 'id', order: 'desc' }
		])
		.limit(limit)
		.select(COLUMNS);
	if (before) {
		query.andWhere('id', '<', before);
	}
	return query;
};

/** Whether this session already has a `sync` entry newer than `seconds`. */
const hasRecentSync = async (sessionId, seconds, db = knex) =>
	Boolean(
		await db('access_logs')
			.where({ session_id: sessionId, action: 'sync' })
			.andWhere('created_at', '>', knex.raw('now() - make_interval(secs => ?)', [seconds]))
			.first('id')
	);

/** Deletes entries older than `days`. For the maintenance job. */
const removeOld = async (days, db = knex) =>
	db('access_logs')
		.where('created_at', '<', knex.raw('now() - make_interval(days => ?)', [days]))
		.del();

export { insert, findForUser, hasRecentSync, removeOld };
