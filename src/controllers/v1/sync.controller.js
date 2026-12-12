import * as syncService from '../../services/sync.service.js';
import { sendSuccess } from '../../utils/response.handler.js';

// 200 with one result per operation, in request order (also when some of them conflict or fail).
const push = async (req, res) => {
	sendSuccess(res, 200, { message: 'Operations were processed.', data: await syncService.push(req.user.id, req.body ?? {}) });
};

const pull = async (req, res) => {
	sendSuccess(res, 200, { data: await syncService.pull(req.user.id, req.query) });
};

export { push, pull };
