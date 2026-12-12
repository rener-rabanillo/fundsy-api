import knex from '../config/database.js';

/**
 * Counts one hit in a fixed window, atomically (one statement, so concurrent requests can't both slip under the
 * limit). A window that has ended starts over at 1.
 *
 * @param {Buffer} key SHA-256 of "<limiter>:<subject>"
 * @param {number} windowSeconds
 * @param {import('knex').Knex} [db]
 * @returns {Promise<{ hits: number, reset_at: string }>}
 */
const hit = async (key, windowSeconds, db = knex) => {
	const { rows } = await db.raw(
		`INSERT INTO rate_limits (key, hits, reset_at)
		VALUES (?, 1, now() + make_interval(secs => ?))
		ON CONFLICT (key) DO UPDATE SET
			hits = CASE WHEN rate_limits.reset_at <= now() THEN 1 ELSE rate_limits.hits + 1 END,
			reset_at = CASE WHEN rate_limits.reset_at <= now() THEN EXCLUDED.reset_at ELSE rate_limits.reset_at END
		RETURNING hits, reset_at`,
		[key, windowSeconds]
	);
	return rows[0];
};

/** Deletes counters whose window has ended. For the maintenance job. */
const removeExpired = async (db = knex) => db('rate_limits').where('reset_at', '<=', knex.fn.now()).del();

export { hit, removeExpired };
