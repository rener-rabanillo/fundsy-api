import * as userService from '../../services/user.service.js';
import * as accessService from '../../services/access.service.js';
import { sendSuccess } from '../../utils/response.handler.js';

const getUser = async (req, res) => {
	sendSuccess(res, 200, { data: { user: await userService.getProfile(req.user.id) } });
};

const updateUserName = async (req, res) => {
	const user = await userService.updateName(req.user.id, req.body ?? {});
	sendSuccess(res, 200, { message: 'Name was successfully updated.', data: { user } });
};

const updateUserEmail = async (req, res) => {
	const user = await userService.updateEmail(req.user.id, req.body ?? {});
	sendSuccess(res, 200, { message: 'Email was successfully updated.', data: { user } });
};

const updateUserPassword = async (req, res) => {
	await userService.updatePassword(req.user.id, req.user.sessionId, req.body ?? {});
	sendSuccess(res, 200, { message: 'Password was successfully updated.' });
};

const updateUserTwoFactor = async (req, res) => {
	const user = await userService.updateTwoFactor(req.user.id, req.body ?? {});
	sendSuccess(res, 200, { message: `Two-factor authentication was successfully ${user.two_factor_enabled ? 'enabled' : 'disabled'}.`, data: { user } });
};

const deleteUser = async (req, res) => {
	await userService.deleteUser(req.user.id, req.body ?? {});
	sendSuccess(res, 200, { message: 'User was successfully deleted.' });
};

const getAccessLogs = async (req, res) => {
	sendSuccess(res, 200, { data: await accessService.listAccessLogs(req.user.id, req.query) });
};

const getSessions = async (req, res) => {
	sendSuccess(res, 200, { data: { sessions: await accessService.listSessions(req.user.id, req.user.sessionId) } });
};

const deleteSession = async (req, res) => {
	await accessService.revokeSession(req.user.id, req.user.sessionId, req.params.id);
	sendSuccess(res, 200, { message: 'Session was successfully signed out.' });
};

export { getUser, updateUserName, updateUserEmail, updateUserPassword, updateUserTwoFactor, deleteUser, getAccessLogs, getSessions, deleteSession };
