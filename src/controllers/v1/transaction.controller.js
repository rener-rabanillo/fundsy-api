import * as transactionService from '../../services/transaction.service.js';

const getTransactions = async (req, res) => {
    const userId = req.user.id;
    try {
        const transactions = await transactionService.getTransactions(userId);
        res.status(200).json(transactions);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

const getTransaction = async (req, res) => {
    const userId = req.user.id;
    const { id } = req.params;
    try {
        const transaction = await transactionService.getTransaction(id);
        if (!transaction) {
            return res.status(404).json({ message: 'Resource not found.'});
        }
        if (transaction.userId !== userId) {
            return res.status(403).json({ message: 'You do not have permission to access this resource.'});
        }
        res.status(200).json(transaction);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

const createTransaction = async (req, res) => {
    const userId = req.user.id;
    const data = req.body;
    data.userId = userId;
    try {
        const newTransaction = await transactionService.createTransaction(data);
        res.status(201).json({
            message: 'Transaction was successfully created.',
            data: newTransaction
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

const updateTransaction = async (req, res) => {
    const userId = req.user.id;
    const { id } = req.params;
    const data = req.body;
    data.id = id;
    try {
        const transaction = await transactionService.getTransaction(data.id);
        if (!transaction) {
            return res.status(404).json({ message: 'Resource not found.'});
        }
        if (transaction.userId !== userId) {
            return res.status(403).json({ message: 'You do not have permission to access this resource.'});
        }
        const updatedTransaction = await transactionService.updateTransaction(data);
        res.status(200).json({
            message: 'Transaction was successfully updated.',
            data: updatedTransaction
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

const deleteTransaction = async (req, res) => {
    const userId = req.user.id;
    const { id } = req.params;
    try {
        const transaction = await transactionService.getTransaction(id);
        if (!transaction) {
            return res.status(404).json({ message: 'Resource not found.'});
        }
        if (transaction.userId !== userId) {
            return res.status(403).json({ message: 'You do not have permission to access this resource.'});
        }
        await transactionService.deleteTransaction(id);
        res.status(200).json({ message: 'Transaction was successfully deleted.' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

export { getTransactions, getTransaction, createTransaction, updateTransaction, deleteTransaction };