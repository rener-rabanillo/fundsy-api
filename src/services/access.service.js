import * as accessLogModel from '../models/accessLog.model.js';
import * as sessionModel from '../models/session.model.js';
import { parseId } from '../models/codecs.js';
import { generateUuid } from '../utils/crypto.handler.js';
import { conflict, notFound, unprocessable } from '../utils/http.error.js';

// Access logs and active sessions for the app's Security screen.
//
// - Entries: log_in (success, or failed for a wrong password / wrong two-factor code on an existing account),
//   otp_request (a code was emailed), log_out, sync (at most one per session per SYNC_LOG_INTERVAL_SECONDS, so a
//   device syncing every few minutes doesn't flood the list). Kept ACCESS_LOG_RETENTION_DAYS.
// - Only the device's User-Agent is stored: no IP address, no location, no request data.
// - Sessions are the `sessions` rows (one per signed-in device). `last_used_at` moves on every refresh and sync.
const ACCESS_LOG_RETENTION_DAYS = 90;
const SYNC_LOG_INTERVAL_SECONDS = 60 * 60;
const DEFAULT_LOG_LIMIT = 50;
const MAX_LOG_LIMIT = 200;
const MAX_USER_AGENT_LENGTH = 512;

const ACTIONS = ['log_in', 'otp_request', 'log_out', 'sync'];

const clipUserAgent = (userAgent) => (typeof userAgent === 'string' && userAgent.trim() !== '' ? userAgent.slice(0, MAX_USER_AGENT_LENGTH) : null);

/**
 * Records an entry. Best effort: a failure is logged (code only) and never fails the request it describes.
 *
 * @param {{ userId: string, sessionId?: string | null, action: 'log_in' | 'otp_request' | 'log_out' | 'sync', status: 'success' | 'failed', userAgent?: string }} entry
 */
const recordAccess = async ({ userId, sessionId = null, action, status, userAgent }) => {
	if (!ACTIONS.includes(action)) {
		throw new Error(`Unknown access action: ${action}`);
	}
	try {
		await accessLogModel.insert({ id: generateUuid(), user_id: userId, session_id: sessionId, action, status, user_agent: clipUserAgent(userAgent) });
	} catch (error) {
		console.error('Access log failed', action, error.code ?? error.name);
	}
};

/** After a successful sync request: marks the session used and logs a `sync` entry once per interval. Best effort. */
const noteSync = async ({ id: userId, sessionId }, userAgent) => {
	try {
		await sessionModel.touch(userId, sessionId);
		if (!(await accessLogModel.hasRecentSync(sessionId, SYNC_LOG_INTERVAL_SECONDS))) {
			await recordAccess({ userId, sessionId, action: 'sync', status: 'success', userAgent });
		}
	} catch (error) {
		console.error('Sync access note failed', error.code ?? error.name);
	}
};

const parseLimit = (value) => {
	if (value === undefined) {
		return DEFAULT_LOG_LIMIT;
	}
	const limit = Number(value);
	if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LOG_LIMIT) {
		throw unprocessable('INVALID_LIMIT', `The limit must be an integer from 1 to ${MAX_LOG_LIMIT}.`);
	}
	return limit;
};

/**
 * @param {string} userId
 * @param {{ limit?: unknown, before?: unknown }} query
 * @returns {Promise<{ access_logs: object[], has_more: boolean }>} newest first
 */
const listAccessLogs = async (userId, { limit: rawLimit, before }) => {
	const limit = parseLimit(rawLimit);
	const rows = await accessLogModel.findForUser(userId, { limit: limit + 1, before: before === undefined ? null : parseId(before, 'before') });
	return {
		access_logs: rows.slice(0, limit).map((row) => ({ id: row.id, action: row.action, status: row.status, device: row.user_agent, occurred_at: row.created_at })),
		has_more: rows.length > limit
	};
};

/** The user's signed-in devices, this one marked `is_current`. */
const listSessions = async (userId, currentSessionId) => {
	const rows = await sessionModel.findLive(userId);
	return rows.map((row) => ({
		id: row.id,
		device: row.user_agent,
		created_at: row.created_at,
		last_used_at: row.last_used_at,
		expires_at: row.expires_at,
		is_current: row.id === currentSessionId
	}));
};

/**
 * Signs another device out: its refresh token stops working at once; an access token it already holds keeps working
 * until it expires (at most 15 minutes). This device signs out with POST /auth/logout instead.
 */
const revokeSession = async (userId, currentSessionId, rawSessionId) => {
	const sessionId = parseId(rawSessionId, 'session id');
	if (sessionId === currentSessionId) {
		throw conflict('CURRENT_SESSION', 'This is the current session: sign out with /auth/logout.');
	}
	if ((await sessionModel.removeForUser(userId, sessionId)) === 0) {
		throw notFound('Session not found.');
	}
};

export { ACCESS_LOG_RETENTION_DAYS, recordAccess, noteSync, listAccessLogs, listSessions, revokeSession };
