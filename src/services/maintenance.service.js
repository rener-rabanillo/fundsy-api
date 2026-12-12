import * as sessionModel from '../models/session.model.js';
import * as otpModel from '../models/otp.model.js';
import * as rateLimitModel from '../models/rateLimit.model.js';
import * as userModel from '../models/user.model.js';
import * as syncModel from '../models/sync.model.js';
import * as accessLogModel from '../models/accessLog.model.js';
import * as riskAnalysisModel from '../models/riskAnalysis.model.js';
import * as aiTokenUsageModel from '../models/aiTokenUsage.model.js';
import { ACCESS_LOG_RETENTION_DAYS } from './access.service.js';
import { RISK_ANALYSIS_RETENTION_DAYS } from './riskAnalysis.service.js';
import { TOKEN_WINDOW_SECONDS } from './chat.service.js';

// Hourly cleanup of rows that only matter for a while. Every step is idempotent, so running it on several server
// instances at once is harmless.
const INTERVAL_MS = 60 * 60 * 1000;
const UNVERIFIED_RETENTION_DAYS = 7;
// A retried push is recognized by its operation_id for this long (the app gives up on an operation after 10 tries).
const SYNC_OPERATION_RETENTION_DAYS = 30;

const runMaintenance = async () => {
	await sessionModel.removeExpired();
	await otpModel.removeOld();
	await rateLimitModel.removeExpired();
	await userModel.removeStaleUnverified(UNVERIFIED_RETENTION_DAYS);
	await syncModel.removeOldOperations(SYNC_OPERATION_RETENTION_DAYS);
	await accessLogModel.removeOld(ACCESS_LOG_RETENTION_DAYS);
	await riskAnalysisModel.removeOld(RISK_ANALYSIS_RETENTION_DAYS);
	await aiTokenUsageModel.removeExpired(TOKEN_WINDOW_SECONDS);
};

/** Runs the cleanup now and then every hour. The timer doesn't keep the process alive. */
const startMaintenance = () => {
	const run = () => runMaintenance().catch((error) => console.error('Maintenance failed', error.name, error.code ?? ''));
	run();
	setInterval(run, INTERVAL_MS).unref();
};

export { runMaintenance, startMaintenance };
