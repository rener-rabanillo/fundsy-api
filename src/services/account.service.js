import { generateUuid } from '../utils/crypto.handler.js';
import Account from '../models/account.model.js';

const getAccounts = async (userId) => {
    try {
        return await Account.findAll(userId);
    } catch (error) {
        throw error;
    }
}

const getAccount = async (id) => {
    try {
        return await Account.findById(id);
    } catch (error) {
        throw error;
    }
}

const createAccount = async (data) => {
    try {
        const id = generateUuid();
        data.id = id;
        await Account.create(data);
        return await Account.findById(id);
    } catch (error) {
        throw error;
    }
}

const updateAccount = async (data) => {
    try {
        await Account.update(data);
        return await Account.findById(data.id);
    } catch (error) {
        throw error;
    }
}

const deleteAccount = async (id) => {
    try {
        await Account.delete(id);
    } catch (error) {
        throw error;
    }
}

export { getAccounts, getAccount, createAccount, updateAccount, deleteAccount };