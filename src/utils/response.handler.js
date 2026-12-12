// The response envelope of every endpoint.
//
// Success: { status: 'success', message?, data? }
// Error:   { status: 'error', error: { code, message, details? } }   (sent by error.middleware.js)

/**
 * @param {import('express').Response} res
 * @param {number} statusCode
 * @param {{ message?: string, data?: object }} [body]
 */
const sendSuccess = (res, statusCode, { message, data } = {}) => {
	const body = { status: 'success' };
	if (message !== undefined) {
		body.message = message;
	}
	if (data !== undefined) {
		body.data = data;
	}
	res.status(statusCode).json(body);
};

/**
 * @param {string} code UPPER_SNAKE_CASE reason
 * @param {string} message
 * @param {object} [details]
 */
const errorBody = (code, message, details) => ({ status: 'error', error: details === undefined ? { code, message } : { code, message, details } });

export { sendSuccess, errorBody };
