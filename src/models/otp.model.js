import knex from '../config/database.js';

// One-time passwords sent by email. A code is live while consumed_at and revoked_at are NULL and expires_at is in
// the future. Only an HMAC of the code is stored (code_hash).

const COLUMNS = ['id', 'user_id', 'purpose', 'code_hash', 'attempts', 'created_at', 'expires_at', 'challenge_expires_at', 'consumed_at', 'token_used_at'];

/**
 * @param {{ id: string, user_id: string, purpose: string, code_hash: Buffer, expires_at: Date, challenge_expires_at?: Date | null }} otp
 * @param {import('knex').Knex} [db]
 */
const insert = async (otp, db = knex) => db('otp_codes').insert(otp);

const live = (db, userId, purpose) => db('otp_codes').where({ user_id: userId, purpose }).whereNull('consumed_at').whereNull('revoked_at').andWhere('expires_at', '>', knex.fn.now());

/** Revokes every live code of this purpose (a new one replaces them). */
const revokeLive = async (userId, purpose, db = knex) => live(db, userId, purpose).update({ revoked_at: knex.fn.now(3) });

/** The newest live code, locked for the rest of the transaction (so concurrent guesses are counted one by one). */
const findLiveForUpdate = async (userId, purpose, db = knex) => (await live(db, userId, purpose).orderBy('created_at', 'desc').forUpdate().first(COLUMNS)) ?? null;

/**
 * The newest two-factor code of a sign-in that is still open (started with a correct password, not completed, and
 * within its challenge window), even if the code itself expired or was revoked. A resend is only allowed then.
 */
const findOpenChallenge = async (userId, db = knex) =>
	(await db('otp_codes')
		.where({ user_id: userId, purpose: 'two_factor_authentication' })
		.whereNull('consumed_at')
		.andWhere('challenge_expires_at', '>', knex.fn.now())
		.orderBy('created_at', 'desc')
		.first(COLUMNS)) ?? null;

/** Counts a wrong guess. Returns the new number of attempts. */
const addAttempt = async (id, db = knex) => {
	const [row] = await db('otp_codes').where({ id }).increment('attempts', 1).returning(['attempts']);
	return row.attempts;
};

const revoke = async (id, db = knex) =>
	db('otp_codes')
		.where({ id })
		.update({ revoked_at: knex.fn.now(3) });

const consume = async (id, db = knex) =>
	db('otp_codes')
		.where({ id })
		.update({ consumed_at: knex.fn.now(3) });

/**
 * Marks the verification token of a verified password-reset code as used, once. Returns false if it was already
 * used (or the id doesn't belong to this user).
 */
const useResetToken = async (id, userId, db = knex) => {
	const updated = await db('otp_codes')
		.where({ id, user_id: userId, purpose: 'password_reset' })
		.whereNotNull('consumed_at')
		.whereNull('token_used_at')
		.update({ token_used_at: knex.fn.now(3) });
	return updated === 1;
};

/** Deletes codes older than a day (every code and verification token has expired by then). For the maintenance job. */
const removeOld = async (db = knex) => db('otp_codes').where('created_at', '<', knex.raw("now() - interval '1 day'")).del();

export { insert, revokeLive, findLiveForUpdate, findOpenChallenge, addAttempt, revoke, consume, useResetToken, removeOld };
