import express from 'express';
import { authController } from '../../controllers/v1/index.js';
import { rateLimit, byIp, byBodyEmail } from '../../middlewares/rateLimit.middleware.js';
import { RESEND_AFTER_SECONDS, OTP_SEND_LIMITER, otpSendSubject } from '../../services/otp.service.js';
import { normalizeEmail } from '../../utils/input.handler.js';

const router = express.Router();

const MINUTE = 60;
const HOUR = 60 * MINUTE;

const perIp = (name, limit, windowSeconds) => rateLimit({ name, limit, windowSeconds, key: byIp });

// One code per email and purpose every RESEND_AFTER_SECONDS, shared by registration and /otp/request.
const otpCooldown = (purposeOf, emailField) =>
	rateLimit({
		name: OTP_SEND_LIMITER,
		limit: 1,
		windowSeconds: RESEND_AFTER_SECONDS,
		message: 'Wait before requesting another code.',
		key: (req) => {
			const purpose = purposeOf(req);
			const email = req.body?.[emailField];
			return typeof purpose === 'string' && typeof email === 'string' && email.trim() !== '' ? otpSendSubject(purpose, normalizeEmail(email)) : null;
		}
	});

// Sign-in: per IP against spraying many accounts, per email against guessing one account's password.
router.post('/login', perIp('login_ip', 20, 15 * MINUTE), rateLimit({ name: 'login_email', limit: 10, windowSeconds: 15 * MINUTE, key: byBodyEmail('email') }), authController.logIn);

router.post(
	'/register',
	perIp('register_ip', 10, HOUR),
	otpCooldown(() => 'verify_email', 'email'),
	authController.register
);

router.post(
	'/otp/request',
	perIp('otp_request_ip', 20, HOUR),
	otpCooldown((req) => req.body?.purpose, 'identifier'),
	rateLimit({ name: 'otp_request_identifier', limit: 10, windowSeconds: HOUR, key: byBodyEmail('identifier') }),
	authController.requestOtp
);

// Each code also allows only 5 wrong guesses (otp.service.js); these stop guessing across many codes.
router.post(
	'/otp/verify',
	perIp('otp_verify_ip', 30, 15 * MINUTE),
	rateLimit({ name: 'otp_verify_identifier', limit: 10, windowSeconds: 15 * MINUTE, key: byBodyEmail('identifier') }),
	authController.verifyOtp
);

router.post('/password/reset', perIp('password_reset_ip', 10, 15 * MINUTE), authController.resetPassword);

router.post('/refresh', perIp('refresh_ip', 60, 15 * MINUTE), authController.refresh);

router.post('/logout', authController.logOut);

export default router;
