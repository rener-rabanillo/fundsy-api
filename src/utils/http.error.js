/**
 * An error with an HTTP status and a stable, UPPER_SNAKE_CASE `code` the app can branch on. Thrown anywhere below
 * the controllers; the error middleware sends it as `{ status: 'error', error: { code, message, details? } }`.
 */
class HttpError extends Error {
	/**
	 * @param {number} status HTTP status code.
	 * @param {string} code Stable reason in capitals (e.g. `VERSION_CONFLICT`).
	 * @param {string} message Short English sentence for developers (the app shows its own localized text).
	 * @param {object} [details] Extra context, e.g. `{ record }` (the server's current record) on a conflict.
	 */
	constructor(status, code, message, details) {
		super(message);
		this.name = 'HttpError';
		this.status = status;
		this.code = code;
		this.details = details;
	}
}

/** 400: the request itself is malformed (not JSON, not an object, a bad id in the URL). */
const badRequest = (code, message) => new HttpError(400, code, message);
/** 401: missing, invalid or expired access token, or wrong sign-in credentials. Nothing else. */
const unauthorized = (code, message) => new HttpError(401, code, message);
/** 403: authenticated but not allowed (e.g. wrong current password, email not verified). */
const forbidden = (code, message) => new HttpError(403, code, message);
const notFound = (message = 'Resource not found.') => new HttpError(404, 'NOT_FOUND', message);
/** 409: conflicts with the stored state (stale version, duplicate, record still in use). */
const conflict = (code, message, details) => new HttpError(409, code, message, details);
/** 422: well-formed but invalid fields (wrong type, failed rule, weak password, wrong OTP). */
const unprocessable = (code, message, details) => new HttpError(422, code, message, details);
const tooManyRequests = (message = 'Too many requests. Try again later.', details) => new HttpError(429, 'TOO_MANY_REQUESTS', message, details);

// PostgreSQL errors that come from bad input or a conflicting state, by SQLSTATE. The constraint name (e.g.
// `check_transactions_amount`) goes in details so the client can tell which rule failed; driver messages don't, as
// they can contain SQL or values.
const POSTGRES_ERRORS = {
	23505: [409, 'DUPLICATE', 'A record with the same key already exists.'],
	23503: [409, 'REFERENCE_VIOLATION', 'The change conflicts with related records (a missing parent, or a record still in use).'],
	// ON DELETE RESTRICT raises restrict_violation, not foreign_key_violation.
	23001: [409, 'REFERENCE_VIOLATION', 'The record is still used by other records.'],
	23514: [422, 'CONSTRAINT_VIOLATION', 'A value breaks a rule of the record.'],
	23502: [422, 'MISSING_VALUE', 'A required value is missing.'],
	'22P02': [422, 'INVALID_VALUE', 'A value has the wrong format.'],
	22003: [422, 'INVALID_VALUE', 'A number is out of range.'],
	22007: [422, 'INVALID_VALUE', 'A date or time has the wrong format.'],
	22008: [422, 'INVALID_VALUE', 'A date or time is out of range.']
};

/**
 * Translates a PostgreSQL error caused by the data (a broken constraint, a bad value) into an HttpError.
 *
 * @param {Error & { code?: string, constraint?: string }} error
 * @returns {HttpError | null} null for any other error (a bug or an outage: a 500)
 */
const fromPostgresError = (error) => {
	const known = POSTGRES_ERRORS[error?.code];
	if (!known) {
		return null;
	}
	const [status, code, message] = known;
	return new HttpError(status, code, message, error.constraint ? { constraint: error.constraint } : undefined);
};

export { HttpError, badRequest, unauthorized, forbidden, notFound, conflict, unprocessable, tooManyRequests, fromPostgresError };
