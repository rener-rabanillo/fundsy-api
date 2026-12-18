import * as userModel from '../models/user.model.js';
import * as sessionModel from '../models/session.model.js';
import { writeForUser } from './sync.service.js';
import { parseVersion } from './record.service.js';
import { PASSWORD_RULE } from './auth.service.js';
import { hashPassword, comparePassword } from '../utils/crypto.handler.js';
import { checkName, checkEmail, checkPassword, checkPasswordPresent, normalizeEmail } from '../utils/input.handler.js';
import { forbidden, notFound, conflict, unprocessable } from '../utils/http.error.js';

// The signed-in user. Name and email are the app's synced `profile` entity, so they change with optimistic
// concurrency (the profile's `version`) and record a sync change. The password and two_factor_enabled aren't part
// of the profile.

const getProfile = async (userId) => {
	const profile = await userModel.findProfile(userId);
	if (!profile) {
		throw notFound('User not found.');
	}
	return profile;
};

// 403, not 401: a 401 would make the app's HTTP client treat it as an expired access token.
const assertPassword = async (userId, password) => {
	const credentials = await userModel.findCredentialsById(userId);
	if (!credentials || !checkPasswordPresent(password) || !(await comparePassword(password, credentials.password_hash))) {
		throw forbidden('INCORRECT_PASSWORD', 'The current password is incorrect.');
	}
};

const changeProfile = async (userId, baseVersion, changes) => {
	try {
		return await writeForUser(userId, async (trx, recordChange) => {
			const current = await userModel.findProfile(userId, trx);
			if (current.version !== baseVersion) {
				throw conflict('VERSION_CONFLICT', 'The profile was changed elsewhere.', { record: current });
			}
			const profile = await userModel.updateProfile(userId, { ...changes, version: current.version + 1 }, trx);
			await recordChange('profile', userId, 'upsert', profile.version);
			return profile;
		});
	} catch (error) {
		if (error.code === '23505' && error.constraint === 'uq_users_email') {
			throw conflict('EMAIL_TAKEN', 'Email already exists.');
		}
		throw error;
	}
};

/** @param {{ name?: unknown, version?: unknown }} input */
const updateName = async (userId, { name, version }) => {
	if (!checkName(name)) {
		throw unprocessable('INVALID_NAME', 'The name must be 1 to 50 characters.');
	}
	return changeProfile(userId, parseVersion(version), { name: name.trim() });
};

/** @param {{ email?: unknown, current_password?: unknown, version?: unknown }} input */
const updateEmail = async (userId, { email, current_password: currentPassword, version }) => {
	if (!checkEmail(email)) {
		throw unprocessable('INVALID_EMAIL', 'The email is not valid.');
	}
	const baseVersion = parseVersion(version);
	await assertPassword(userId, currentPassword);
	return changeProfile(userId, baseVersion, { email: normalizeEmail(email) });
};

/**
 * Changes the password and signs out every other session (this device stays signed in).
 *
 * @param {{ current_password?: unknown, new_password?: unknown }} input
 */
const updatePassword = async (userId, sessionId, { current_password: currentPassword, new_password: newPassword }) => {
	if (!checkPassword(newPassword)) {
		throw unprocessable('WEAK_PASSWORD', PASSWORD_RULE);
	}
	await assertPassword(userId, currentPassword);
	await userModel.updatePasswordHash(userId, await hashPassword(newPassword));
	await sessionModel.removeOthers(userId, sessionId);
};

/**
 * Turns two-factor authentication on or off. When on, every sign-in also needs a code emailed to the user.
 *
 * @param {{ enabled?: unknown, current_password?: unknown }} input
 */
const updateTwoFactor = async (userId, { enabled, current_password: currentPassword }) => {
	if (typeof enabled !== 'boolean') {
		throw unprocessable('INVALID_PAYLOAD', 'enabled must be true or false.');
	}
	await assertPassword(userId, currentPassword);
	const user = await userModel.setTwoFactor(userId, enabled);
	if (!user) {
		throw notFound('User not found.');
	}
	return user;
};

/**
 * Deletes the user and, by cascade, all of their data and sessions. It can't be undone, so the current password is
 * required (403 `INCORRECT_PASSWORD`), like the other account changes.
 *
 * @param {{ current_password?: unknown }} input
 */
const deleteUser = async (userId, { current_password: currentPassword }) => {
	await assertPassword(userId, currentPassword);
	const deleted = await userModel.remove(userId);
	if (deleted === 0) {
		throw notFound('User not found.');
	}
};

export { getProfile, updateName, updateEmail, updatePassword, updateTwoFactor, deleteUser };
