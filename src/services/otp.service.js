import knex from '../config/database.js';
import env from '../config/env.js';
import * as otpModel from '../models/otp.model.js';
import * as rateLimitModel from '../models/rateLimit.model.js';
import { sendMail } from './mail.service.js';
import { generateUuid, generateOtp, hashOtp, digestsEqual, hashRateLimitKey } from '../utils/crypto.handler.js';
import { unprocessable } from '../utils/http.error.js';

// One-time passwords sent by email, for three purposes: verifying the email at registration, resetting a
// forgotten password, and the second step of sign-in when two-factor authentication is on.
//
// A code lives OTP_TTL_SECONDS and allows MAX_ATTEMPTS wrong guesses. Sending a new code revokes the previous
// one. Resends are throttled per email and purpose by the rate limiter (RESEND_AFTER_SECONDS).

const PURPOSES = ['verify_email', 'password_reset', 'two_factor_authentication'];
const OTP_TTL_SECONDS = 5 * 60;
const RESEND_AFTER_SECONDS = 60;
const MAX_ATTEMPTS = 5;
// A two-factor sign-in can ask for new codes for this long after the correct password was given.
const TWO_FACTOR_CHALLENGE_SECONDS = 10 * 60;

/** What the client is told after a code is (or would be) sent. */
const DELIVERY = Object.freeze({ expires_in_seconds: OTP_TTL_SECONDS, resend_after_seconds: RESEND_AFTER_SECONDS });

// The resend cooldown is the rate limiter named OTP_SEND_LIMITER, keyed by otpSendSubject. The auth router applies
// it to registration and /otp/request; startResendCooldown starts it for a code sent by another path (the
// two-factor code of a sign-in), so an immediate /otp/request is refused the same way.
const OTP_SEND_LIMITER = 'otp_send';
const otpSendSubject = (purpose, email) => `${purpose}:${email}`;
const startResendCooldown = async (purpose, email) => rateLimitModel.hit(hashRateLimitKey(`${OTP_SEND_LIMITER}:${otpSendSubject(purpose, email)}`), RESEND_AFTER_SECONDS);

const EMAILS = {
	verify_email: { subject: 'Verify your Fundsy email', intro: 'Use this code to verify your email address and finish creating your Fundsy account.' },
	password_reset: { subject: 'Reset your Fundsy password', intro: 'Use this code to reset your Fundsy password.' },
	two_factor_authentication: { subject: 'Your Fundsy sign-in code', intro: 'Use this code to finish signing in to Fundsy.' }
};

const invalidOtp = () => unprocessable('INVALID_OTP', 'The code is wrong or has expired. Request a new one.');

const sendOtpEmail = async (email, purpose, code) => {
	const { subject, intro } = EMAILS[purpose];
	const minutes = OTP_TTL_SECONDS / 60;
	const ignore = "If you didn't ask for this code, ignore this email. Never share it with anyone.";
	await sendMail({
		to: email,
		subject,
		text: `${intro}\n\n${code}\n\nThe code expires in ${minutes} minutes.\n\n${ignore}`,
		html: `<p>${intro}</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px">${code}</p><p>The code expires in ${minutes} minutes.</p><p>${ignore}</p>`
	});
};

/**
 * Creates a new code for the user (revoking any live one of the same purpose) and emails it.
 *
 * @param {{ id: string, email: string }} user
 * @param {string} purpose one of PURPOSES
 * @param {{ challengeExpiresAt?: Date | string | null }} [options] two_factor_authentication: end of the sign-in window
 */
const sendOtp = async (user, purpose, { challengeExpiresAt = null } = {}) => {
	const id = generateUuid();
	const code = generateOtp();
	await knex.transaction(async (trx) => {
		await otpModel.revokeLive(user.id, purpose, trx);
		await otpModel.insert(
			{
				id,
				user_id: user.id,
				purpose,
				code_hash: hashOtp(env.jwtSecretKey, id, code),
				expires_at: new Date(Date.now() + OTP_TTL_SECONDS * 1000),
				challenge_expires_at: purpose === 'two_factor_authentication' ? (challengeExpiresAt ?? new Date(Date.now() + TWO_FACTOR_CHALLENGE_SECONDS * 1000)) : null
			},
			trx
		);
	});
	await sendOtpEmail(user.email, purpose, code);
};

/**
 * Checks a code against the user's live code of this purpose and consumes it. A wrong guess is counted; the code
 * is revoked after MAX_ATTEMPTS. Every failure is the same 422 INVALID_OTP, so a caller can't tell a wrong code
 * from an expired or missing one.
 *
 * @returns {Promise<{ id: string }>} the consumed code's row
 */
const verifyOtp = async (userId, purpose, code) => {
	if (typeof code !== 'string' || !/^\d{6}$/.test(code)) {
		throw invalidOtp();
	}
	// The transaction returns instead of throwing, so a counted wrong guess is committed.
	const otp = await knex.transaction(async (trx) => {
		const live = await otpModel.findLiveForUpdate(userId, purpose, trx);
		if (!live) {
			return null;
		}
		if (!digestsEqual(live.code_hash, hashOtp(env.jwtSecretKey, live.id, code))) {
			const attempts = await otpModel.addAttempt(live.id, trx);
			if (attempts >= MAX_ATTEMPTS) {
				await otpModel.revoke(live.id, trx);
			}
			return null;
		}
		await otpModel.consume(live.id, trx);
		return live;
	});
	if (!otp) {
		throw invalidOtp();
	}
	return otp;
};

export { PURPOSES, OTP_SEND_LIMITER, otpSendSubject, startResendCooldown, DELIVERY, RESEND_AFTER_SECONDS, TWO_FACTOR_CHALLENGE_SECONDS, invalidOtp, sendOtp, verifyOtp };
