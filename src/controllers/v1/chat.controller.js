import * as chatService from '../../services/chat.service.js';
import { sendSuccess } from '../../utils/response.handler.js';

// 200 with `data: { message: { role: 'assistant', content }, usage }`: Fundsy's reply and the token allowance after
// it. Nothing but the token count is saved. 429 AI_QUOTA_EXCEEDED once the daily allowance is used up.
const sendMessage = async (req, res) => {
	sendSuccess(res, 200, { data: await chatService.reply(req.user.id, req.body) });
};

// 200 with `data: { usage: { limit_tokens, used_tokens, remaining_tokens, resets_at } }`.
const getUsage = async (req, res) => {
	sendSuccess(res, 200, { data: await chatService.getUsage(req.user.id) });
};

export { sendMessage, getUsage };
