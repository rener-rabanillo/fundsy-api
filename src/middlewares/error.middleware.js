import { HttpError, fromPostgresError } from '../utils/http.error.js';
import { errorBody } from '../utils/response.handler.js';

/**
 * Last middleware: sends every error as `{ status: 'error', error: { code, message, details? } }`.
 * Never logs request bodies.
 */
// eslint-disable-next-line no-unused-vars -- Express recognizes error handlers by their four parameters.
const handleError = (error, req, res, next) => {
	if (error instanceof HttpError) {
		if (error.status === 429 && Number.isInteger(error.details?.retry_after_seconds)) {
			res.set('Retry-After', String(error.details.retry_after_seconds));
		}
		return res.status(error.status).json(errorBody(error.code, error.message, error.details));
	}

	// Body parser errors (malformed JSON, body too large).
	if (error.type === 'entity.parse.failed') {
		return res.status(400).json(errorBody('INVALID_JSON', 'The request body is not valid JSON.'));
	}
	if (error.type === 'entity.too.large') {
		return res.status(413).json(errorBody('PAYLOAD_TOO_LARGE', 'The request body is too large.'));
	}

	const postgresError = fromPostgresError(error);
	if (postgresError) {
		return res.status(postgresError.status).json(errorBody(postgresError.code, postgresError.message, postgresError.details));
	}

	console.error(error.name, error.code ?? '', error.stack);
	res.status(500).json(errorBody('INTERNAL_ERROR', 'An error occurred in the server.'));
};

/** For unmatched routes, before handleError. */
const handleNotFound = (req, res) => {
	res.status(404).json(errorBody('NOT_FOUND', 'Resource not found.'));
};

export { handleError, handleNotFound };
