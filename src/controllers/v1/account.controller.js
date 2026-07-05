import * as accountService from '../../services/account.service.js';

const getAccounts = async (req, res) => {
    const userId = req.user.id;
    try {
        const accounts = await accountService.getAccounts(userId);
        res.status(200).json(accounts);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

const getAccount = async (req, res) => {
    const userId = req.user.id;
    const { id } = req.params;
    try {
        const account = await accountService.getAccount(id);
        if (!account) {
            return res.status(404).json({ message: 'Resource not found.'});
        }
        if (account.userId !== userId) {
            return res.status(403).json({ message: 'You do not have permission to access this resource.'});
        }
        res.status(200).json(account);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

const createAccount = async (req, res) => {
    const userId = req.user.id;
    const data = req.body;
    data.userId = userId;
    try {
        const newAccount = await accountService.createAccount(data);
        res.status(201).json({
            message: 'Account was successfully created.',
            data: newAccount
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

const updateAccount = async (req, res) => {
    const userId = req.user.id;
    const { id } = req.params;
    const data = req.body;
    data.id = id;
    try {
        const account = await accountService.getAccount(data.id);
        if (!account) {
            return res.status(404).json({ message: 'Resource not found.'});
        }
        if (account.userId !== userId) {
            return res.status(403).json({ message: 'You do not have permission to access this resource.'});
        }
        const updatedAccount = await accountService.updateAccount(data);
        res.status(200).json({
            message: 'Account was successfully updated.',
            data: updatedAccount
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

const deleteAccount = async (req, res) => {
    const userId = req.user.id;
    const { id } = req.params;
    try {
        const account = await accountService.getAccount(id);
        if (!account) {
            return res.status(404).json({ message: 'Resource not found.'});
        }
        if (account.userId !== userId) {
            return res.status(403).json({ message: 'You do not have permission to access this resource.'});
        }
        await accountService.deleteAccount(id);
        res.status(200).json({ message: 'Account was successfully deleted.' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

export { getAccounts, getAccount, createAccount, updateAccount, deleteAccount };