import express from 'express';
import * as userController from '../controllers/user.controller.js';

const router = express.Router();

router.get('/', userController.getUser);

router.patch('/name', userController.updateUserName);

router.patch('/email', userController.updateUserEmail);

router.patch('/password', userController.updateUserPassword);

router.patch('/profile-picture', userController.updateUserProfilePicture);

router.delete('/', userController.deleteUser);

export default router;