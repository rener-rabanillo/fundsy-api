import { defineTable } from './table.model.js';
import { uuid, text, integer, localDateTime, utc } from './codecs.js';

// Mirrors the app's `transactions` table (sync entity `transaction`). Transfer legs are rows here too; their link
// is in `transfers`.
const { toRecord, findAll, findById, findByIds, findWhere, insert, update, remove } = defineTable({
	table: 'transactions',
	columns: {
		id: uuid,
		account_id: uuid,
		category_id: uuid,
		kind: text,
		occurred_at: localDateTime,
		description: text,
		debit: integer,
		credit: integer,
		note: text,
		automation_type: text,
		automation_fingerprint: text,
		scheduled_transaction_id: uuid,
		version: integer,
		created_at: utc,
		updated_at: utc,
		import_fingerprint: text
	}
});

export { toRecord, findAll, findById, findByIds, findWhere, insert, update, remove };
