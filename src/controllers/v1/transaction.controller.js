import * as transactionService from '../../services/transaction.service.js';
import { sendSuccess } from '../../utils/response.handler.js';

const getTransactions = async (req, res) => {
	sendSuccess(res, 200, { data: { transactions: await transactionService.list(req.user.id) } });
};

const getTransaction = async (req, res) => {
	sendSuccess(res, 200, { data: { transaction: await transactionService.get(req.user.id, req.params.id) } });
};

const createTransaction = async (req, res) => {
	const transaction = await transactionService.create(req.user.id, req.body ?? {});
	sendSuccess(res, 201, { message: 'Transaction was successfully created.', data: { transaction } });
};

const updateTransaction = async (req, res) => {
	const transaction = await transactionService.update(req.user.id, req.params.id, req.body ?? {});
	sendSuccess(res, 200, { message: 'Transaction was successfully updated.', data: { transaction } });
};

const deleteTransaction = async (req, res) => {
	await transactionService.remove(req.user.id, req.params.id, req.query.version);
	sendSuccess(res, 200, { message: 'Transaction was successfully deleted.' });
};

export { getTransactions, getTransaction, createTransaction, updateTransaction, deleteTransaction };
