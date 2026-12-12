/**
 * AI token usage (server-only): how many DeepSeek tokens (prompt + completion, as DeepSeek reports them) each user
 * has used per AI feature in the current window. A window starts with the first metered request and lasts 24 hours;
 * the next request after it ends starts a new one at 0. One row per user and feature, deleted with the user; rows
 * whose window ended are removed by the maintenance job.
 *
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const up = async (knex) => {
	await knex.schema.createTable('ai_token_usage', (table) => {
		table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
		table.text('feature').notNullable();
		table.timestamp('window_started_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.integer('tokens_used').notNullable().defaultTo(0);
		table.timestamp('updated_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.primary(['user_id', 'feature']);
		table.index(['window_started_at'], 'idx_ai_token_usage_window_started_at'); // cleanup
		table.check("feature IN ('chat')", [], 'check_ai_token_usage_feature');
		table.check('tokens_used >= 0', [], 'check_ai_token_usage_tokens_used');
	});
};

/**
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const down = async (knex) => {
	await knex.schema.dropTable('ai_token_usage');
};
