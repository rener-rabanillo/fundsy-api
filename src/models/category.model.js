import { defineTable } from './table.model.js';
import { uuid, text, integer, boolean, utc } from './codecs.js';

// Mirrors the app's `categories` table (sync entity `category`).
const { toRecord, findAll, findById, findByIds, findWhere, insert, update, remove } = defineTable({
	table: 'categories',
	columns: {
		id: uuid,
		type: text,
		name: text,
		icon: text,
		color: integer,
		is_hidden: boolean,
		version: integer,
		created_at: utc,
		updated_at: utc
	}
});

export { toRecord, findAll, findById, findByIds, findWhere, insert, update, remove };
