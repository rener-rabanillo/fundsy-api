import { generateUuid } from '../utils/crypto.handler.js';
import Transaction from '../models/transaction.model.js';

const getTransactions = async (userId) => {
    try {
        return await Transaction.findAll(userId);
    } catch (error) {
        throw error;
    }
}

const getTransaction = async (id) => {
    try {
        return await Transaction.findById(id);
    } catch (error) {
        throw error;
    }
}

const createTransaction = async (data) => {
    try {
        const id = generateUuid();
        data.id = id;
        await Transaction.create(data);
        return await Transaction.findById(id);
    } catch (error) {
        throw error;
    }
}

const updateTransaction = async (data) => {
    try {
        await Transaction.update(data);
        return await Transaction.findById(data.id);
    } catch (error) {
        throw error;
    }
}

const deleteTransaction = async (id) => {
    try {
        await Transaction.delete(id);
    } catch (error) {
        throw error;
    }
}

export { getTransactions, getTransaction, createTransaction, updateTransaction, deleteTransaction };