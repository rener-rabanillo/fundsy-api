import { defineTable } from './table.model.js';
import { uuid, text, integer, date, utc } from './codecs.js';

// Mirrors the app's `goals` table (sync entity `goal`). `variable` goals have only a target; `fixed` goals also
// have a contribution schedule (initial_date, contribution_period, goal_term_in_months): check_goals_fixed_attributes.
// amount_funded is stored (it is the user's funding, not derived) and counts against the money bag.
const { toRecord, findAll, findById, findByIds, findWhere, insert, update, remove } = defineTable({
	table: 'goals',
	columns: {
		id: uuid,
		type: text,
		name: text,
		icon: text,
		color: integer,
		amount_funded: integer,
		target_amount: integer,
		initial_date: date,
		contribution_period: text,
		first_day_of_semi_monthly: integer,
		second_day_of_semi_monthly: integer,
		goal_term_in_months: integer,
		achieved_at: date,
		version: integer,
		created_at: utc,
		updated_at: utc
	}
});

export { toRecord, findAll, findById, findByIds, findWhere, insert, update, remove };
