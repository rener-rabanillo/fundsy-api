import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcrypt';
import { v7 } from 'uuid';

/** A new UUID v7 (time-ordered), the same kind of id the app generates. */
const generateUuid = () => v7();

const hashPassword = async (password) => bcrypt.hash(password, 10);

const comparePassword = async (password, hashedPassword) => bcrypt.compare(password, hashedPassword);

/** An opaque refresh token: 256 random bits, base64url. */
const generateRefreshToken = () => randomBytes(32).toString('base64url');

/** The SHA-256 digest stored in sessions.token_hash. A fast hash is enough: the token is random, not a password. */
const hashRefreshToken = (token) => createHash('sha256').update(token).digest();

/** A 6-digit one-time password from a cryptographically secure source. */
const generateOtp = () => randomInt(0, 1_000_000).toString().padStart(6, '0');

/**
 * HMAC-SHA256 of an OTP, keyed with the server secret and bound to the code's row id. A 6-digit code has only a
 * million values, so a plain hash would be reversible from a leaked table; the HMAC isn't without the secret.
 */
const hashOtp = (secret, otpId, code) => createHmac('sha256', secret).update(`otp:${otpId}:${code}`).digest();

/** Constant-time comparison of two digests. */
const digestsEqual = (a, b) => a.length === b.length && timingSafeEqual(a, b);

/** SHA-256 of a rate-limit subject (so no raw email or IP address is stored). */
const hashRateLimitKey = (key) => createHash('sha256').update(key).digest();

export { generateUuid, hashPassword, comparePassword, generateRefreshToken, hashRefreshToken, generateOtp, hashOtp, digestsEqual, hashRateLimitKey };
