import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import 'dotenv/config';

import authRouter from './src/routers/auth.router.js';
import userRouter from './src/routers/user.router.js';
import accountRouter from './src/routers/account.router.js';
import categoryRouter from './src/routers/category.router.js';
import transactionRouter from './src/routers/transaction.router.js';
import { verifyAuthorization } from './src/middlewares/auth.middleware.js';

const app = express();
const HOST = process.env.HOST;
const PORT = process.env.PORT;

// Third-party Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Routers
app.use('/auth', authRouter);
app.use('/api/user', verifyAuthorization, userRouter);
app.use('/api/accounts', verifyAuthorization, accountRouter);
app.use('/api/categories', verifyAuthorization, categoryRouter);
app.use('/api/transactions', verifyAuthorization, transactionRouter);

// Fallback
app.use((req, res) => { res.status(404).json({ message: 'Resource not found.'}) });

app.listen(PORT, HOST, () => {
    console.log(`Server running on port ${PORT}`);
});