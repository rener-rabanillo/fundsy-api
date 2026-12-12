import { verifyAccessToken } from '../services/auth.service.js';
import { unauthorized } from '../utils/http.error.js';

/**
 * Requires `Authorization: Bearer <access token>` and puts `{ id, sessionId }` on `req.user`. The check is
 * stateless (no database query): a token stays valid until it expires, even after its session ends.
 */
const verifyAuthorization = (req, res, next) => {
	const authHeader = req.get('Authorization');
	if (!authHeader || !authHeader.startsWith('Bearer ')) {
		return next(unauthorized('INVALID_TOKEN', 'Invalid or missing token.'));
	}
	try {
		req.user = verifyAccessToken(authHeader.slice('Bearer '.length));
	} catch (error) {
		if (error.name === 'TokenExpiredError') {
			return next(unauthorized('TOKEN_EXPIRED', 'The access token has expired.'));
		}
		if (error.name === 'JsonWebTokenError' || error.name === 'NotBeforeError') {
			return next(unauthorized('INVALID_TOKEN', 'Invalid or missing token.'));
		}
		return next(error);
	}
	next();
};

export { verifyAuthorization };
