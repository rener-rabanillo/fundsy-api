import * as categoryModel from '../models/category.model.js';
import * as budgetAllocationModel from '../models/budgetAllocation.model.js';
import { createRecordService, removeRecords } from './record.service.js';

// A category's budget allocations are deleted with it (each with a tombstone). Transactions, scheduled transactions
// and earned-interest accounts that use it block the delete (FK RESTRICT): the app moves them to a replacement
// category first. Categories are normally hidden (is_hidden) rather than deleted.
const beforeRemove = async ({ trx, userId, record, recordChange }) => {
	const allocations = await budgetAllocationModel.findWhere(userId, { category_id: record.id }, trx);
	await removeRecords({ trx, userId, model: budgetAllocationModel, entityType: 'budget_allocation', records: allocations, recordChange });
};

const { list, get, create, update, remove } = createRecordService({ model: categoryModel, entityType: 'category', label: 'Category', beforeRemove });

export { list, get, create, update, remove };
