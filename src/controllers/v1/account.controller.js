import * as accountService from '../../services/account.service.js';
import { sendSuccess } from '../../utils/response.handler.js';

const getAccounts = async (req, res) => {
	sendSuccess(res, 200, { data: { accounts: await accountService.list(req.user.id) } });
};

const getAccount = async (req, res) => {
	sendSuccess(res, 200, { data: { account: await accountService.get(req.user.id, req.params.id) } });
};

const createAccount = async (req, res) => {
	const account = await accountService.create(req.user.id, req.body ?? {});
	sendSuccess(res, 201, { message: 'Account was successfully created.', data: { account } });
};

const updateAccount = async (req, res) => {
	const account = await accountService.update(req.user.id, req.params.id, req.body ?? {});
	sendSuccess(res, 200, { message: 'Account was successfully updated.', data: { account } });
};

const deleteAccount = async (req, res) => {
	await accountService.remove(req.user.id, req.params.id, req.query.version);
	sendSuccess(res, 200, { message: 'Account was successfully deleted.' });
};

export { getAccounts, getAccount, createAccount, updateAccount, deleteAccount };
