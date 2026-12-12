/**
 * Mirrors the app's `reminders` table (synced). The app's device-local `scheduled_notifications` and
 * `notifications` tables are not mirrored.
 *
 * The app's cleanup triggers (trg_*_delete_reminders) are not mirrored either: the app pushes an explicit reminder
 * delete before deleting the record it points to, and a trigger would delete rows without recording them in
 * sync_changes.
 *
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const up = async (knex) => {
	// entity_id is polymorphic (an account, goal or scheduled transaction, depending on reminder_type), so it has no FK.
	await knex.schema.createTable('reminders', (table) => {
		table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
		table.uuid('id').notNullable();
		table.text('reminder_type').notNullable();
		table.uuid('entity_id');
		table.boolean('is_enabled').notNullable().defaultTo(true);
		table.smallint('offset_days').notNullable().defaultTo(0);
		table.text('time_of_day').notNullable().defaultTo('09:00'); // 'HH:MM', local
		table.integer('version').notNullable().defaultTo(0);
		table.timestamp('created_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.timestamp('updated_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.primary(['user_id', 'id']);
		table.check("reminder_type IN ('daily_log', 'credit_due', 'liability_due', 'loan_due', 'goal_funding', 'scheduled_transaction')", [], 'check_reminders_reminder_type');
		table.check(
			`(reminder_type = 'daily_log' AND entity_id IS NULL AND offset_days = 0) OR
			(reminder_type <> 'daily_log' AND entity_id IS NOT NULL)`,
			[],
			'check_reminders_entity_id'
		);
		table.check('offset_days BETWEEN 0 AND 14', [], 'check_reminders_offset_days');
		table.check("time_of_day ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'", [], 'check_reminders_time_of_day');
		table.check('version >= 0', [], 'check_reminders_version');
	});

	// One reminder per record (and one daily_log reminder, whose entity_id is NULL).
	await knex.raw('CREATE UNIQUE INDEX uq_reminders_type_entity ON reminders (user_id, reminder_type, entity_id) NULLS NOT DISTINCT');
};

/**
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const down = async (knex) => {
	await knex.schema.dropTable('reminders');
};
