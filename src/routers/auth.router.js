import express from 'express';
import * as authController from '../controllers/auth.controller.js';

const router = express.Router();

router.post('/signup', authController.signUp);

router.post('/login', authController.logIn);

router.post('/refresh', authController.refresh);

export default router;