import express from 'express';
import { userController } from '../../controllers/v1/index.js';
import { rateLimit, byUser } from '../../middlewares/rateLimit.middleware.js';

const router = express.Router();

router.get('/', userController.getUser);

router.patch('/name', userController.updateUserName);

router.patch('/email', userController.updateUserEmail);

router.patch('/password', userController.updateUserPassword);

router.patch('/two-factor', userController.updateUserTwoFactor);

// Needs the current password: limited so it can't be guessed from a stolen session.
router.delete('/', rateLimit({ name: 'user_delete', limit: 10, windowSeconds: 15 * 60, key: byUser }), userController.deleteUser);

// Security screen: what happened on the account, and which devices are signed in.
router.get('/access-logs', userController.getAccessLogs);

router.get('/sessions', userController.getSessions);

router.delete('/sessions/:id', userController.deleteSession);

export default router;
