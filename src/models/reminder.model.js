import { defineTable } from './table.model.js';
import { uuid, text, integer, boolean, utc } from './codecs.js';

// Mirrors the app's `reminders` table (sync entity `reminder`). entity_id is polymorphic (account, goal or
// scheduled transaction) and has no foreign key.
const { toRecord, findAll, findById, findByIds, findWhere, insert, update, remove } = defineTable({
	table: 'reminders',
	columns: {
		id: uuid,
		reminder_type: text,
		entity_id: uuid,
		is_enabled: boolean,
		offset_days: integer,
		time_of_day: text,
		version: integer,
		created_at: utc,
		updated_at: utc
	}
});

export { toRecord, findAll, findById, findByIds, findWhere, insert, update, remove };
