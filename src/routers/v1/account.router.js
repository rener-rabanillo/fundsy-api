import express from 'express';
import { accountController } from '../../controllers/v1';

const router = express.Router();

router.get('/', accountController.getAccounts);

router.get('/:id', accountController.getAccount);

router.post('/', accountController.createAccount);

router.put('/:id', accountController.updateAccount);

router.delete('/:id', accountController.deleteAccount);

export default router;