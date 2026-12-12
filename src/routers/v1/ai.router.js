import express from 'express';
import { aiController, chatController, riskAnalysisController } from '../../controllers/v1/index.js';
import { rateLimit, byUser } from '../../middlewares/rateLimit.middleware.js';

const router = express.Router();

// Every call costs DeepSeek tokens: 30 receipts per user per hour.
router.post('/receipts/interpret', rateLimit({ name: 'ai_receipt', limit: 30, windowSeconds: 3600, key: byUser }), aiController.interpretReceipt);

// The Fundsy assistant chat: each message reads the user's data and costs DeepSeek tokens, so 60 per user per hour.
router.post('/chat', rateLimit({ name: 'ai_chat', limit: 60, windowSeconds: 3600, key: byUser }), chatController.sendMessage);
router.get('/chat/usage', chatController.getUsage);

// Risk analysis: a Monte Carlo run (about a second of CPU) plus DeepSeek, so 10 per user per hour. A repeat with
// unchanged data is answered from the cache but still counts.
router.post('/risk-analysis', rateLimit({ name: 'ai_risk_analysis', limit: 10, windowSeconds: 3600, key: byUser }), riskAnalysisController.analyze);
router.get('/risk-analysis/latest', riskAnalysisController.getLatest);

export default router;
