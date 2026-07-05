import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import 'dotenv/config';

import * as routerV1 from './src/routers/v1';
import { verifyAuthorization } from './src/middlewares/auth.middleware.js';

const app = express();
const HOST = process.env.HOST;
const PORT = process.env.PORT;

// Third-party Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Routers
app.use('/api/v1/auth', routerV1.authRouter);
app.use('/api/v1/user', verifyAuthorization, routerV1.userRouter);
app.use('/api/v1/accounts', verifyAuthorization, routerV1.accountRouter);
app.use('/api/v1/categories', verifyAuthorization, routerV1.categoryRouter);
app.use('/api/v1/transactions', verifyAuthorization, routerV1.transactionRouter);

// Fallback
app.use((req, res) => { res.status(404).json({ message: 'Resource not found.'}) });

app.listen(PORT, HOST, () => {
    console.log(`Server running on port ${PORT}`);
});