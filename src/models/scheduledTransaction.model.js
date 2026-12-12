import { defineTable } from './table.model.js';
import { uuid, text, integer, boolean, date, localDateTime, utc } from './codecs.js';

// Mirrors the app's `scheduled_transactions` table (sync entity `scheduled_transaction`).
const { toRecord, findAll, findById, findByIds, findWhere, insert, update, remove } = defineTable({
	table: 'scheduled_transactions',
	columns: {
		id: uuid,
		type: text,
		source_account_id: uuid,
		destination_account_id: uuid,
		category_id: uuid,
		description: text,
		amount: integer,
		note: text,
		posting_cycle: text,
		first_day_of_semi_monthly: integer,
		second_day_of_semi_monthly: integer,
		start_at: localDateTime,
		end_date: date,
		next_occurrence_at: localDateTime,
		is_active: boolean,
		version: integer,
		created_at: utc,
		updated_at: utc
	}
});

export { toRecord, findAll, findById, findByIds, findWhere, insert, update, remove };
