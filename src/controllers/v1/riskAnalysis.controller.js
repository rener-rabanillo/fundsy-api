import * as riskAnalysisService from '../../services/riskAnalysis.service.js';
import { sendSuccess } from '../../utils/response.handler.js';

// 200 with `data: { analysis }`: the simulation's results, risk scores and DeepSeek's explanation. Nothing is saved
// to the user's records.
const analyze = async (req, res) => {
	sendSuccess(res, 200, { data: await riskAnalysisService.analyze(req.user.id, req.body ?? {}) });
};

// 200 with `data: { analysis }` (null when there is none yet).
const getLatest = async (req, res) => {
	sendSuccess(res, 200, { data: await riskAnalysisService.latest(req.user.id) });
};

export { analyze, getLatest };
