import express from 'express';
import { userController } from '../../controllers/v1/index.js';

const router = express.Router();

router.get('/', userController.getUser);

router.patch('/name', userController.updateUserName);

router.patch('/email', userController.updateUserEmail);

router.patch('/password', userController.updateUserPassword);

router.patch('/two-factor', userController.updateUserTwoFactor);

router.delete('/', userController.deleteUser);

// Security screen: what happened on the account, and which devices are signed in.
router.get('/access-logs', userController.getAccessLogs);

router.get('/sessions', userController.getSessions);

router.delete('/sessions/:id', userController.deleteSession);

export default router;
