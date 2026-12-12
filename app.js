import express from 'express';

import env from './src/config/env.js';
import * as routerV1 from './src/routers/v1/index.js';
import { verifyAuthorization } from './src/middlewares/auth.middleware.js';
import { handleError, handleNotFound } from './src/middlewares/error.middleware.js';
import { startMaintenance } from './src/services/maintenance.service.js';

const app = express();
app.disable('x-powered-by');
// Behind a reverse proxy, req.ip (used by the rate limiter) is the client's address only with this set.
app.set('trust proxy', env.trustProxy);

// Sync parses its own (larger) bodies, so it is mounted before the global parser and its 100 KB limit.
app.use('/api/v1/sync', verifyAuthorization, routerV1.syncRouter);

// Third-party Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routers
app.use('/api/v1/auth', routerV1.authRouter);
app.use('/api/v1/user', verifyAuthorization, routerV1.userRouter);
app.use('/api/v1/accounts', verifyAuthorization, routerV1.accountRouter);
app.use('/api/v1/categories', verifyAuthorization, routerV1.categoryRouter);
app.use('/api/v1/transactions', verifyAuthorization, routerV1.transactionRouter);
app.use('/api/v1/ai', verifyAuthorization, routerV1.aiRouter);

// Fallback
app.use(handleNotFound);

// Errors thrown or rejected anywhere above (Express 5 forwards rejected promises from async handlers).
app.use(handleError);

app.listen(env.port, env.host, () => {
	console.log(`Server running on port ${env.port}`);
	// Hourly cleanup of expired sessions, OTPs, rate-limit counters and abandoned registrations.
	startMaintenance();
});
