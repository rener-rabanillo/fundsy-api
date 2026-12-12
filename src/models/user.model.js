import knex from '../config/database.js';

// `users` is also the app's `profile` entity (id, name, email, version, created_at, updated_at). The API's user
// object adds two_factor_enabled. password_hash is only read through findAuthByEmail / findCredentialsById.
const USER_COLUMNS = ['id', 'name', 'email', 'version', 'two_factor_enabled', 'created_at', 'updated_at'];

/** Everything sign-in needs to decide what happens next. */
const AUTH_COLUMNS = ['id', 'name', 'email', 'created_at', 'password_hash', 'email_verified_at', 'two_factor_enabled'];

const findProfile = async (userId, db = knex) => (await db('users').where({ id: userId }).first(USER_COLUMNS)) ?? null;

/** For sign-in, OTPs and registration, by (normalized) email. */
const findAuthByEmail = async (email, db = knex) => (await db('users').where({ email }).first(AUTH_COLUMNS)) ?? null;

const findAuthById = async (userId, db = knex) => (await db('users').where({ id: userId }).first(AUTH_COLUMNS)) ?? null;

const findCredentialsById = async (userId, db = knex) => (await db('users').where({ id: userId }).first('id', 'password_hash')) ?? null;

/**
 * Creates an unverified user (email_verified_at NULL): it can't sign in until its email OTP is verified.
 *
 * @param {{ id: string, name: string, email: string, password_hash: string }} user
 * @param {import('knex').Knex} [db]
 */
const insert = async (user, db = knex) => {
	const [created] = await db('users').insert(user).returning(USER_COLUMNS);
	return created;
};

/**
 * Registering again with the email of a user that never verified it replaces the name and password.
 * Returns null if the user is already verified.
 */
const updateUnverified = async (userId, changes, db = knex) => {
	const [user] = await db('users')
		.where({ id: userId })
		.whereNull('email_verified_at')
		.update({ ...changes, updated_at: knex.fn.now(3) })
		.returning(USER_COLUMNS);
	return user ?? null;
};

/** Returns the user, or null if it was already verified (or doesn't exist). */
const markEmailVerified = async (userId, db = knex) => {
	const [user] = await db('users')
		.where({ id: userId })
		.whereNull('email_verified_at')
		.update({ email_verified_at: knex.fn.now(3) })
		.returning(USER_COLUMNS);
	return user ?? null;
};

/**
 * Updates profile columns (`name`, `email`) and the version. Returns null when the user doesn't exist.
 *
 * @param {string} userId
 * @param {{ name?: string, email?: string, version: number }} changes
 * @param {import('knex').Knex} [db]
 */
const updateProfile = async (userId, changes, db = knex) => {
	const [profile] = await db('users')
		.where({ id: userId })
		.update({ ...changes, updated_at: knex.fn.now(3) })
		.returning(USER_COLUMNS);
	return profile ?? null;
};

const updatePasswordHash = async (userId, passwordHash, db = knex) => db('users').where({ id: userId }).update({ password_hash: passwordHash });

const setTwoFactor = async (userId, enabled, db = knex) => {
	const [user] = await db('users').where({ id: userId }).update({ two_factor_enabled: enabled }).returning(USER_COLUMNS);
	return user ?? null;
};

/** Deletes the user; every synced row, session, OTP and sync record cascades. */
const remove = async (userId, db = knex) => db('users').where({ id: userId }).del();

/** Deletes registrations whose email was never verified (they own no data). For the maintenance job. */
const removeStaleUnverified = async (olderThanDays, db = knex) =>
	db('users')
		.whereNull('email_verified_at')
		.andWhere('created_at', '<', knex.raw('now() - make_interval(days => ?)', [olderThanDays]))
		.del();

export { findProfile, findAuthByEmail, findAuthById, findCredentialsById, insert, updateUnverified, markEmailVerified, updateProfile, updatePasswordHash, setTwoFactor, remove, removeStaleUnverified };
