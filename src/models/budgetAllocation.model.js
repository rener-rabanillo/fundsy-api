import { defineTable } from './table.model.js';
import { uuid, text, integer, boolean, utc } from './codecs.js';

// Mirrors the app's `monthly_budget_allocations` table (sync entity `budget_allocation`).
const { toRecord, findAll, findById, findByIds, findWhere, insert, update, remove } = defineTable({
	table: 'monthly_budget_allocations',
	columns: {
		id: uuid,
		category_id: uuid,
		category_type: text,
		month: text,
		amount_funded: integer,
		ends_budget: boolean,
		amount_released: integer,
		version: integer,
		created_at: utc,
		updated_at: utc
	}
});

export { toRecord, findAll, findById, findByIds, findWhere, insert, update, remove };
