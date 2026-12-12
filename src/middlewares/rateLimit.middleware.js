import * as rateLimitModel from '../models/rateLimit.model.js';
import { hashRateLimitKey } from '../utils/crypto.handler.js';
import { normalizeEmail } from '../utils/input.handler.js';
import { tooManyRequests } from '../utils/http.error.js';

// Fixed-window rate limiting backed by PostgreSQL (rate_limits), so limits hold across restarts and across
// server instances. Each limiter counts hits per subject (an IP address, an email…) and answers 429
// TOO_MANY_REQUESTS with a Retry-After header once the subject is over the limit for the rest of the window.

/**
 * @param {object} options
 * @param {string} options.name unique limiter name; limiters with the same name share their counters
 * @param {number} options.limit hits allowed per window
 * @param {number} options.windowSeconds
 * @param {(req: import('express').Request) => string | null} options.key the subject; null skips the limiter
 * @param {string} [options.message]
 */
const rateLimit = ({ name, limit, windowSeconds, key, message }) => {
	return async (req, res, next) => {
		const subject = key(req);
		if (!subject) {
			return next();
		}
		const { hits, reset_at: resetAt } = await rateLimitModel.hit(hashRateLimitKey(`${name}:${subject}`), windowSeconds);
		if (hits > limit) {
			const retryAfterSeconds = Math.max(1, Math.ceil((Date.parse(resetAt) - Date.now()) / 1000));
			res.set('Retry-After', String(retryAfterSeconds));
			throw tooManyRequests(message, { retry_after_seconds: retryAfterSeconds });
		}
		next();
	};
};

/** Subject: the client's IP address (set TRUST_PROXY behind a reverse proxy, or every client shares one). */
const byIp = (req) => req.ip ?? null;

/** Subject: a normalized email from the JSON body. */
const byBodyEmail = (field) => (req) => {
	const value = req.body?.[field];
	return typeof value === 'string' && value.trim() !== '' ? normalizeEmail(value) : null;
};

/** Subject: the signed-in user (after verifyAuthorization). */
const byUser = (req) => req.user?.id ?? null;

export { rateLimit, byIp, byBodyEmail, byUser };
