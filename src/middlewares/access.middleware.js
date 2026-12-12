import { noteSync } from '../services/access.service.js';

/**
 * For the sync routes: once a request has succeeded, marks its session as used and (at most hourly) logs a `sync`
 * access entry. Runs after the response is sent, so it never delays or fails a sync.
 */
const recordSyncAccess = (req, res, next) => {
	res.on('finish', () => {
		if (req.user && res.statusCode < 400) {
			noteSync(req.user, req.get('User-Agent'));
		}
	});
	next();
};

export { recordSyncAccess };
