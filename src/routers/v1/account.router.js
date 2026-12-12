import express from 'express';
import { accountController } from '../../controllers/v1/index.js';

const router = express.Router();

router.get('/', accountController.getAccounts);

router.get('/:id', accountController.getAccount);

router.post('/', accountController.createAccount);

router.patch('/:id', accountController.updateAccount);

router.delete('/:id', accountController.deleteAccount);

export default router;
