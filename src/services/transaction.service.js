import * as transactionModel from '../models/transaction.model.js';
import { createRecordService } from './record.service.js';
import { unprocessable } from '../utils/http.error.js';

// A transfer is two transaction legs plus a `transfers` row, written together. This endpoint edits single rows,
// so transfer legs are left to sync, where the app pushes all three.
const transfersNotSupported = () => unprocessable('TRANSFERS_NOT_SUPPORTED', 'Transfer legs are written through sync, not this endpoint.');

const validate = (next, current) => {
	if (next.kind === 'transfer' || current?.kind === 'transfer') {
		throw transfersNotSupported();
	}
};

const beforeRemove = async ({ record }) => {
	if (record.kind === 'transfer') {
		throw transfersNotSupported();
	}
};

const { list, get, create, update, remove } = createRecordService({ model: transactionModel, entityType: 'transaction', label: 'Transaction', validate, beforeRemove });

export { list, get, create, update, remove };
