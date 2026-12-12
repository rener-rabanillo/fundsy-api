import knex from '../config/database.js';

// Sessions: one per signed-in device. Only the SHA-256 digest of the refresh token is stored (token_hash).

/**
 * @param {{ id: string, user_id: string, token_hash: Buffer, user_agent: string | null, expires_at: Date }} session
 * @param {import('knex').Knex} [db]
 */
const insert = async (session, db = knex) => db('sessions').insert(session);

/**
 * Swaps the refresh token of the live session that holds `oldHash` for `newHash` and extends its expiry, in one
 * statement, so two concurrent refreshes with the same token can't both succeed.
 *
 * @returns {Promise<{ id: string, user_id: string } | null>} the session, or null if the token is unknown or expired
 */
const rotate = async (oldHash, newHash, expiresAt, db = knex) => {
	const [session] = await db('sessions')
		.where({ token_hash: oldHash })
		.andWhere('expires_at', '>', knex.fn.now())
		.update({ token_hash: newHash, expires_at: expiresAt, last_used_at: knex.fn.now(3) })
		.returning(['id', 'user_id']);
	return session ?? null;
};

/**
 * Deletes the session holding this refresh token.
 *
 * @returns {Promise<{ id: string, user_id: string } | null>} the deleted session, or null if there was none
 */
const removeByTokenHash = async (tokenHash, db = knex) => {
	const [session] = await db('sessions').where({ token_hash: tokenHash }).del().returning(['id', 'user_id']);
	return session ?? null;
};

/** The user's live sessions (signed-in devices), most recently used first. Never the token digest. */
const findLive = async (userId, db = knex) =>
	db('sessions')
		.where({ user_id: userId })
		.andWhere('expires_at', '>', knex.fn.now())
		.orderBy([
			{ column: 'last_used_at', order: 'desc' },
			{ column: 'id', order: 'desc' }
		])
		.select('id', 'user_agent', 'created_at', 'last_used_at', 'expires_at');

/** Deletes one of the user's sessions. Returns the number deleted (0 if it isn't theirs or doesn't exist). */
const removeForUser = async (userId, sessionId, db = knex) => db('sessions').where({ user_id: userId, id: sessionId }).del();

/** Marks the session as used now (it made an authenticated sync request). */
const touch = async (userId, sessionId, db = knex) =>
	db('sessions')
		.where({ user_id: userId, id: sessionId })
		.update({ last_used_at: knex.fn.now(3) });

/** Deletes every session of the user except `keepSessionId` (e.g. after a password change). */
const removeOthers = async (userId, keepSessionId, db = knex) => db('sessions').where({ user_id: userId }).whereNot({ id: keepSessionId }).del();

/** Deletes every session of the user (e.g. after a password reset: signed out everywhere). */
const removeAll = async (userId, db = knex) => db('sessions').where({ user_id: userId }).del();

/** Deletes expired sessions. For the maintenance job. */
const removeExpired = async (db = knex) => db('sessions').where('expires_at', '<=', knex.fn.now()).del();

export { insert, rotate, removeByTokenHash, findLive, removeForUser, touch, removeOthers, removeAll, removeExpired };
