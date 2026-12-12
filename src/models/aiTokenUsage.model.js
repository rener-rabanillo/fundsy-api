import knex from '../config/database.js';

// Token meters for the AI features (`ai_token_usage`), one row per user and feature. A window starts with the first
// metered request and lasts `windowSeconds`; once it has ended the next request starts a new one. Times are
// compared with the database's now(), so every server instance agrees.

/**
 * The tokens used in the current window and when it ends. A user with no row, or whose window has ended, has used
 * 0 tokens and no window (`resets_at` null).
 *
 * @param {string} userId
 * @param {string} feature
 * @param {number} windowSeconds
 * @param {import('knex').Knex} [db]
 * @returns {Promise<{ tokens_used: number, resets_at: string | null }>}
 */
const find = async (userId, feature, windowSeconds, db = knex) => {
	const { rows } = await db.raw(
		`SELECT tokens_used, window_started_at + make_interval(secs => ?) AS resets_at
		FROM ai_token_usage
		WHERE user_id = ? AND feature = ? AND window_started_at + make_interval(secs => ?) > now()`,
		[windowSeconds, userId, feature, windowSeconds]
	);
	return rows[0] ?? { tokens_used: 0, resets_at: null };
};

/**
 * Adds [tokens] to the current window, or starts a new window with them if the last one has ended. One atomic
 * statement, so concurrent requests all count.
 *
 * @param {string} userId
 * @param {string} feature
 * @param {number} tokens a non-negative integer
 * @param {number} windowSeconds
 * @param {import('knex').Knex} [db]
 * @returns {Promise<{ tokens_used: number, resets_at: string }>}
 */
const add = async (userId, feature, tokens, windowSeconds, db = knex) => {
	const { rows } = await db.raw(
		`INSERT INTO ai_token_usage AS u (user_id, feature, tokens_used, window_started_at, updated_at)
		VALUES (?, ?, ?, now(), now())
		ON CONFLICT (user_id, feature) DO UPDATE SET
			tokens_used = CASE WHEN u.window_started_at + make_interval(secs => ?) <= now() THEN EXCLUDED.tokens_used ELSE u.tokens_used + EXCLUDED.tokens_used END,
			window_started_at = CASE WHEN u.window_started_at + make_interval(secs => ?) <= now() THEN now() ELSE u.window_started_at END,
			updated_at = now()
		RETURNING tokens_used, window_started_at + make_interval(secs => ?) AS resets_at`,
		[userId, feature, tokens, windowSeconds, windowSeconds, windowSeconds]
	);
	return rows[0];
};

/** Deletes meters whose window ended (they count as 0 anyway). For the maintenance job. */
const removeExpired = async (windowSeconds, db = knex) =>
	db('ai_token_usage')
		.where('window_started_at', '<=', knex.raw('now() - make_interval(secs => ?)', [windowSeconds]))
		.del();

export { find, add, removeExpired };
