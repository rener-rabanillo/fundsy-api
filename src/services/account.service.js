import * as accountModel from '../models/account.model.js';
import * as transactionModel from '../models/transaction.model.js';
import * as scheduledTransactionModel from '../models/scheduledTransaction.model.js';
import * as reminderModel from '../models/reminder.model.js';
import { createRecordService, removeRecords } from './record.service.js';
import { conflict } from '../utils/http.error.js';

// Same rules as the app's AccountLocalDatasource.delete: an account is deleted together with its opening balance
// and its reminders; any other transaction (FK RESTRICT) or a scheduled transaction blocks the delete. Accounts
// are normally closed (is_closed) rather than deleted.
const beforeRemove = async ({ trx, userId, record, recordChange }) => {
	const outgoing = await scheduledTransactionModel.findWhere(userId, { source_account_id: record.id }, trx);
	const incoming = await scheduledTransactionModel.findWhere(userId, { destination_account_id: record.id }, trx);
	if (outgoing.length + incoming.length > 0) {
		throw conflict('ACCOUNT_IN_USE', 'The account is used by scheduled transactions.');
	}
	const reminders = await reminderModel.findWhere(userId, { entity_id: record.id }, trx);
	await removeRecords({ trx, userId, model: reminderModel, entityType: 'reminder', records: reminders, recordChange });
	const openingBalances = await transactionModel.findWhere(userId, { account_id: record.id, kind: 'opening_balance' }, trx);
	await removeRecords({ trx, userId, model: transactionModel, entityType: 'transaction', records: openingBalances, recordChange });
};

const { list, get, create, update, remove } = createRecordService({ model: accountModel, entityType: 'account', label: 'Account', beforeRemove });

export { list, get, create, update, remove };
