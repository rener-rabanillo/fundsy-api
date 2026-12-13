import jwt from 'jsonwebtoken';
import knex from '../config/database.js';
import env from '../config/env.js';
import * as userModel from '../models/user.model.js';
import * as sessionModel from '../models/session.model.js';
import * as otpModel from '../models/otp.model.js';
import * as otpService from './otp.service.js';
import { writeForUser } from './sync.service.js';
import { recordAccess } from './access.service.js';
import { generateUuid, hashPassword, comparePassword, generateRefreshToken, hashRefreshToken } from '../utils/crypto.handler.js';
import { checkName, checkEmail, checkPassword, checkPasswordPresent, normalizeEmail } from '../utils/input.handler.js';
import { unauthorized, forbidden, conflict, unprocessable } from '../utils/http.error.js';

// Tokens
// - Access token: a JWT (HS256, JWT_SECRET_KEY, audience 'access') with the user id as `sub` and the session id as
//   `sid`, valid ACCESS_TOKEN_TTL_SECONDS.
// - Refresh token: an opaque random string, one per session, stored as a SHA-256 digest and rotated on every
//   refresh. A session lasts SESSION_TTL_DAYS from its last refresh.
// - Verification token (password reset): a JWT (audience 'password_reset', `jti` = the verified OTP's id), valid
//   RESET_TOKEN_TTL_SECONDS and usable once. The audience keeps it from working as an access token.
//
// Flows
// - Register: creates an unverified user and emails a verify_email OTP. Verifying it creates the session (201).
// - Log in: a correct password on a verified account signs in, unless two-factor is on: then a
//   two_factor_authentication OTP is emailed, and verifying it signs in.
// - Password reset: request a password_reset OTP, verify it for a verification token, send the token with the new
//   password. Every session is signed out.
const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const SESSION_TTL_DAYS = 30;
const RESET_TOKEN_TTL_SECONDS = 10 * 60;
const ACCESS_AUDIENCE = 'access';
const RESET_AUDIENCE = 'password_reset';
const MAX_USER_AGENT_LENGTH = 512;
const PASSWORD_RULE = 'The password must be 8 to 72 characters with a lower-case letter, an upper-case letter, a digit and a symbol.';

const sessionExpiry = () => new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

const toAuthUser = (user) => ({ id: user.id, name: user.name, email: user.email, created_at: user.created_at });

const toTokens = (userId, sessionId, refreshToken) => ({
	access_token: jwt.sign({ sid: sessionId }, env.jwtSecretKey, { subject: userId, audience: ACCESS_AUDIENCE, expiresIn: ACCESS_TOKEN_TTL_SECONDS, algorithm: 'HS256' }),
	refresh_token: refreshToken,
	token_type: 'Bearer'
});

/**
 * Verifies an access token.
 *
 * @param {string} token
 * @returns {{ id: string, sessionId: string }} the user id and session id
 * @throws {jwt.JsonWebTokenError | jwt.TokenExpiredError}
 */
const verifyAccessToken = (token) => {
	const payload = jwt.verify(token, env.jwtSecretKey, { algorithms: ['HS256'], audience: ACCESS_AUDIENCE });
	return { id: payload.sub, sessionId: payload.sid };
};

const createSession = async (userId, userAgent, db = knex) => {
	const sessionId = generateUuid();
	const refreshToken = generateRefreshToken();
	await sessionModel.insert(
		{
			id: sessionId,
			user_id: userId,
			token_hash: hashRefreshToken(refreshToken),
			user_agent: typeof userAgent === 'string' ? userAgent.slice(0, MAX_USER_AGENT_LENGTH) : null,
			expires_at: sessionExpiry()
		},
		db
	);
	await recordAccess({ userId, sessionId, action: 'log_in', status: 'success', userAgent });
	return toTokens(userId, sessionId, refreshToken);
};

// Compared against when the email is unknown, so a failed sign-in takes as long whether or not the account exists.
let dummyPasswordHash;
const getDummyPasswordHash = async () => {
	dummyPasswordHash ??= await hashPassword(generateRefreshToken());
	return dummyPasswordHash;
};

const emailTaken = () => conflict('EMAIL_TAKEN', 'Email already exists.');

const parsePurpose = (purpose) => {
	if (!otpService.PURPOSES.includes(purpose)) {
		throw unprocessable('INVALID_PURPOSE', `The purpose must be one of: ${otpService.PURPOSES.join(', ')}.`);
	}
	return purpose;
};

const parseIdentifier = (identifier) => {
	if (!checkEmail(identifier)) {
		throw unprocessable('INVALID_IDENTIFIER', 'The identifier must be an email address.');
	}
	return normalizeEmail(identifier);
};

/**
 * Creates the user unverified and emails a verify_email code. Registering again with an email that was never
 * verified replaces that registration's name and password and sends a new code.
 *
 * @param {{ name?: unknown, email?: unknown, password?: unknown }} input
 * @returns the OTP delivery info (`expires_in_seconds`, `resend_after_seconds`)
 */
const register = async ({ name, email, password }) => {
	if (!checkName(name)) {
		throw unprocessable('INVALID_NAME', 'The name must be 1 to 50 characters.');
	}
	if (!checkEmail(email)) {
		throw unprocessable('INVALID_EMAIL', 'The email is not valid.');
	}
	if (!checkPassword(password)) {
		throw unprocessable('WEAK_PASSWORD', PASSWORD_RULE);
	}

	const normalizedEmail = normalizeEmail(email);
	const passwordHash = await hashPassword(password);
	const existing = await userModel.findAuthByEmail(normalizedEmail);
	if (existing?.email_verified_at) {
		throw emailTaken();
	}

	let user;
	try {
		user = existing
			? await userModel.updateUnverified(existing.id, { name: name.trim(), password_hash: passwordHash })
			: await userModel.insert({ id: generateUuid(), name: name.trim(), email: normalizedEmail, password_hash: passwordHash });
	} catch (error) {
		if (error.code === '23505' && error.constraint === 'uq_users_email') {
			throw emailTaken();
		}
		throw error;
	}
	if (!user) {
		throw emailTaken(); // verified in the meantime
	}

	await otpService.sendOtp(user, 'verify_email');
	return otpService.DELIVERY;
};

/**
 * @param {{ email?: unknown, password?: unknown }} input
 * @param {string | undefined} userAgent
 * @returns {Promise<{ user: object, tokens: object } | { two_factor_required: true, expires_in_seconds: number, resend_after_seconds: number }>}
 */
const logIn = async ({ email, password }, userAgent) => {
	if (!checkEmail(email) || !checkPasswordPresent(password)) {
		throw unauthorized('INVALID_CREDENTIALS', 'Invalid email or password.');
	}
	const user = await userModel.findAuthByEmail(normalizeEmail(email));
	const matches = await comparePassword(password, user?.password_hash ?? (await getDummyPasswordHash()));
	if (!user || !matches) {
		// Shown to the account's owner on their Security screen (only for an existing, verified account). Not awaited,
		// so the response time doesn't reveal that the account exists. recordAccess never rejects.
		if (user?.email_verified_at) {
			recordAccess({ userId: user.id, action: 'log_in', status: 'failed', userAgent });
		}
		throw unauthorized('INVALID_CREDENTIALS', 'Invalid email or password.');
	}
	// Only revealed to someone who knows the password.
	if (!user.email_verified_at) {
		throw forbidden('EMAIL_NOT_VERIFIED', 'Verify your email first: request a verify_email OTP.');
	}
	if (user.two_factor_enabled) {
		await otpService.startResendCooldown('two_factor_authentication', user.email);
		await otpService.sendOtp(user, 'two_factor_authentication');
		await recordAccess({ userId: user.id, action: 'otp_request', status: 'success', userAgent });
		return { two_factor_required: true, ...otpService.DELIVERY };
	}
	return { user: toAuthUser(user), tokens: await createSession(user.id, userAgent) };
};

/**
 * Emails a code if the account can use one for this purpose, and answers the same either way, so the response
 * doesn't reveal whether the email is registered. The email is sent in the background for the same reason
 * (timing).
 *
 * - verify_email: registered, not verified yet.
 * - password_reset: registered and verified.
 * - two_factor_authentication: a resend during a sign-in that already passed the password check.
 *
 * @param {{ identifier?: unknown, channel?: unknown, purpose?: unknown }} input
 * @param {string | undefined} userAgent
 */
const requestOtp = async ({ identifier, channel, purpose }, userAgent) => {
	const email = parseIdentifier(identifier);
	if (channel !== 'email') {
		throw unprocessable('UNSUPPORTED_CHANNEL', "The only channel is 'email'.");
	}
	parsePurpose(purpose);

	const user = await userModel.findAuthByEmail(email);
	let eligible = false;
	let challengeExpiresAt = null;
	if (user && purpose === 'verify_email') {
		eligible = !user.email_verified_at;
	} else if (user && purpose === 'password_reset') {
		eligible = Boolean(user.email_verified_at);
	} else if (user && purpose === 'two_factor_authentication' && user.email_verified_at && user.two_factor_enabled) {
		const challenge = await otpModel.findOpenChallenge(user.id);
		eligible = Boolean(challenge);
		challengeExpiresAt = challenge?.challenge_expires_at ?? null;
	}

	if (eligible) {
		otpService.sendOtp(user, purpose, { challengeExpiresAt }).catch((error) => console.error('OTP email failed', purpose, error.name, error.code ?? ''));
		// In the background too, like the email, so the timing doesn't reveal the account.
		recordAccess({ userId: user.id, action: 'otp_request', status: 'success', userAgent });
	}
	return otpService.DELIVERY;
};

/**
 * Verifies a code. What it returns depends on the purpose:
 * - verify_email: marks the email verified, records the profile as the user's first sync change, signs in
 *   (`created: true`).
 * - two_factor_authentication: signs in.
 * - password_reset: a single-use verification token for resetPassword.
 *
 * @param {{ identifier?: unknown, purpose?: unknown, otp?: unknown }} input
 * @param {string | undefined} userAgent
 */
const verifyOtp = async ({ identifier, purpose, otp }, userAgent) => {
	const email = parseIdentifier(identifier);
	parsePurpose(purpose);

	const user = await userModel.findAuthByEmail(email);
	const applies =
		user &&
		((purpose === 'verify_email' && !user.email_verified_at) ||
			(purpose === 'password_reset' && user.email_verified_at) ||
			(purpose === 'two_factor_authentication' && user.email_verified_at && user.two_factor_enabled));
	if (!applies) {
		throw otpService.invalidOtp();
	}

	let verified;
	try {
		verified = await otpService.verifyOtp(user.id, purpose, otp);
	} catch (error) {
		// A wrong sign-in code is a failed sign-in for the owner's Security screen.
		if (purpose === 'two_factor_authentication') {
			await recordAccess({ userId: user.id, action: 'log_in', status: 'failed', userAgent });
		}
		throw error;
	}

	if (purpose === 'password_reset') {
		const verificationToken = jwt.sign({}, env.jwtSecretKey, { subject: user.id, jwtid: verified.id, audience: RESET_AUDIENCE, expiresIn: RESET_TOKEN_TTL_SECONDS, algorithm: 'HS256' });
		return { verification_token: verificationToken, expires_in_seconds: RESET_TOKEN_TTL_SECONDS };
	}

	if (purpose === 'verify_email') {
		const profile = await writeForUser(user.id, async (trx, recordChange) => {
			const marked = await userModel.markEmailVerified(user.id, trx);
			if (!marked) {
				throw otpService.invalidOtp();
			}
			await recordChange('profile', user.id, 'upsert', marked.version);
			return marked;
		});
		return { created: true, user: toAuthUser(profile), tokens: await createSession(user.id, userAgent) };
	}

	return { created: false, user: toAuthUser(user), tokens: await createSession(user.id, userAgent) };
};

/**
 * Sets a new password with a verification token from verifyOtp (password_reset). The token works once. Every
 * session is signed out. The current password is refused (422 SAME_PASSWORD) without using the token.
 *
 * @param {{ verification_token?: unknown, new_password?: unknown }} input
 */
const resetPassword = async ({ verification_token: verificationToken, new_password: newPassword }) => {
	const invalidToken = () => unprocessable('INVALID_VERIFICATION_TOKEN', 'The verification token is invalid, expired or already used.');
	if (typeof verificationToken !== 'string' || verificationToken.length === 0) {
		throw invalidToken();
	}
	let payload;
	try {
		payload = jwt.verify(verificationToken, env.jwtSecretKey, { algorithms: ['HS256'], audience: RESET_AUDIENCE });
	} catch {
		throw invalidToken();
	}
	if (!checkPassword(newPassword)) {
		throw unprocessable('WEAK_PASSWORD', PASSWORD_RULE);
	}

	// Checked before the token is used, so the user can pick another password with the same token.
	const credentials = await userModel.findCredentialsById(payload.sub);
	if (!credentials) {
		throw invalidToken();
	}
	if (await comparePassword(newPassword, credentials.password_hash)) {
		throw unprocessable('SAME_PASSWORD', 'The new password cannot be the same as the old password.');
	}

	const passwordHash = await hashPassword(newPassword);
	await knex.transaction(async (trx) => {
		if (!(await otpModel.useResetToken(payload.jti, payload.sub, trx))) {
			throw invalidToken();
		}
		await userModel.updatePasswordHash(payload.sub, passwordHash, trx);
		await sessionModel.removeAll(payload.sub, trx);
	});
};

/** Rotates the refresh token: the old one stops working, the session (and its id) stays. */
const refresh = async (refreshToken) => {
	if (typeof refreshToken !== 'string' || refreshToken.length === 0) {
		throw unauthorized('INVALID_REFRESH_TOKEN', 'Invalid or expired refresh token.');
	}
	const nextToken = generateRefreshToken();
	const session = await sessionModel.rotate(hashRefreshToken(refreshToken), hashRefreshToken(nextToken), sessionExpiry());
	if (!session) {
		throw unauthorized('INVALID_REFRESH_TOKEN', 'Invalid or expired refresh token.');
	}
	return toTokens(session.user_id, session.id, nextToken);
};

/**
 * Ends the session that holds this refresh token. Idempotent. Access tokens already issued for it stay valid until
 * they expire (at most ACCESS_TOKEN_TTL_SECONDS).
 */
const logOut = async (refreshToken, userAgent) => {
	if (typeof refreshToken === 'string' && refreshToken.length > 0) {
		const session = await sessionModel.removeByTokenHash(hashRefreshToken(refreshToken));
		if (session) {
			await recordAccess({ userId: session.user_id, sessionId: session.id, action: 'log_out', status: 'success', userAgent });
		}
	}
};

export { PASSWORD_RULE, verifyAccessToken, register, logIn, requestOtp, verifyOtp, resetPassword, refresh, logOut };
