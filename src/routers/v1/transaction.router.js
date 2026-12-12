import express from 'express';
import { transactionController } from '../../controllers/v1/index.js';

const router = express.Router();

router.get('/', transactionController.getTransactions);

router.get('/:id', transactionController.getTransaction);

router.post('/', transactionController.createTransaction);

router.patch('/:id', transactionController.updateTransaction);

router.delete('/:id', transactionController.deleteTransaction);

export default router;
