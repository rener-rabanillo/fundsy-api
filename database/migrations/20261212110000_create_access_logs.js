/**
 * Access logs (server-only): one row per sign-in, verification code sent, sign-out or sync, for the app's Security
 * screen. No IP address or location is stored, only the device's User-Agent. Deleted after 90 days by the
 * maintenance job, and with the user.
 *
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const up = async (knex) => {
	await knex.schema.createTable('access_logs', (table) => {
		table.uuid('id').primary(); // UUID v7, so it also sorts by time
		table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
		// The session involved, when there is one. No foreign key: the log outlives the session.
		table.uuid('session_id');
		table.text('action').notNullable();
		table.text('status').notNullable();
		table.text('user_agent');
		table.timestamp('created_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.index(['user_id', 'created_at'], 'idx_access_logs_user_created_at');
		table.index(['session_id', 'action', 'created_at'], 'idx_access_logs_session_action_created_at'); // sync de-duplication
		table.index(['created_at'], 'idx_access_logs_created_at'); // cleanup
		table.check("action IN ('log_in', 'otp_request', 'log_out', 'sync')", [], 'check_access_logs_action');
		table.check("status IN ('success', 'failed')", [], 'check_access_logs_status');
	});
};

/**
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const down = async (knex) => {
	await knex.schema.dropTable('access_logs');
};
