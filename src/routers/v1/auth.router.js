import express from 'express';
import { authController } from '../../controllers/v1';

const router = express.Router();

router.post('/signup', authController.signUp);

router.post('/login', authController.logIn);

router.post('/refresh', authController.refresh);

export default router;