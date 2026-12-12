import * as receiptService from '../../services/receipt.service.js';
import { sendSuccess } from '../../utils/response.handler.js';

// 200 with `data: { receipt }`: a proposed transaction for the app's form. Nothing is saved.
const interpretReceipt = async (req, res) => {
	sendSuccess(res, 200, { data: await receiptService.interpret(req.user.id, req.body) });
};

export { interpretReceipt };
