import express from 'express';
import * as accountController from '../controllers/account.controller.js';

const router = express.Router();

router.get('/', accountController.getAccounts);

router.get('/:id', accountController.getAccount);

router.post('/', accountController.createAccount);

router.put('/:id', accountController.updateAccount);

router.delete('/:id', accountController.deleteAccount);

export default router;