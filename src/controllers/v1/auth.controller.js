import * as authService from '../../services/auth.service.js';
import { sendSuccess } from '../../utils/response.handler.js';

const OTP_SENT = 'An OTP has been sent.';

// 200 with the OTP delivery info. The 201 with the user and tokens comes from verifyOtp (purpose verify_email).
const register = async (req, res) => {
	sendSuccess(res, 200, { message: OTP_SENT, data: await authService.register(req.body ?? {}) });
};

// 200 with { user, tokens }, or, when two-factor is on, 200 with { two_factor_required: true, … } after emailing a code.
const logIn = async (req, res) => {
	const result = await authService.logIn(req.body ?? {}, req.get('User-Agent'));
	sendSuccess(res, 200, { message: result.two_factor_required ? OTP_SENT : 'User was successfully logged in.', data: result });
};

const requestOtp = async (req, res) => {
	sendSuccess(res, 200, { message: OTP_SENT, data: await authService.requestOtp(req.body ?? {}, req.get('User-Agent')) });
};

const verifyOtp = async (req, res) => {
	const result = await authService.verifyOtp(req.body ?? {}, req.get('User-Agent'));
	if (result.verification_token) {
		return sendSuccess(res, 200, { message: 'OTP verified successfully.', data: result });
	}
	const { created, user, tokens } = result;
	sendSuccess(res, created ? 201 : 200, { message: created ? 'User was successfully registered.' : 'User was successfully logged in.', data: { user, tokens } });
};

const resetPassword = async (req, res) => {
	await authService.resetPassword(req.body ?? {});
	sendSuccess(res, 200, { message: 'Password was successfully reset.' });
};

const refresh = async (req, res) => {
	const tokens = await authService.refresh(req.body?.refresh_token);
	sendSuccess(res, 200, { message: 'Tokens were successfully refreshed.', data: { tokens } });
};

const logOut = async (req, res) => {
	await authService.logOut(req.body?.refresh_token, req.get('User-Agent'));
	sendSuccess(res, 200, { message: 'User was successfully logged out.' });
};

export { register, logIn, requestOtp, verifyOtp, resetPassword, refresh, logOut };
