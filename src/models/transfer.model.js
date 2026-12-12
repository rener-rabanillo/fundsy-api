import { defineTable } from './table.model.js';
import { uuid, integer, utc } from './codecs.js';

// Mirrors the app's `transfers` table (sync entity `transfer`): links the two legs of a transfer, both rows in
// `transactions` with kind 'transfer' (source = debit leg, destination = credit leg). The legs are pushed first as
// `transaction` operations. Deleting either leg cascades to this row, in the app and here alike, so that cascade
// needs no tombstone of its own.
const { toRecord, findAll, findById, findByIds, findWhere, insert, update, remove } = defineTable({
	table: 'transfers',
	columns: {
		id: uuid,
		source_transaction_id: uuid,
		destination_transaction_id: uuid,
		version: integer,
		created_at: utc,
		updated_at: utc
	}
});

export { toRecord, findAll, findById, findByIds, findWhere, insert, update, remove };
