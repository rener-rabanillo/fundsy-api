/**
 * Risk analyses (server-only): one row per finished analysis, so the same data, assumptions and language give back
 * the same answer (the simulation is deterministic, the LLM's explanation is not) and the app can show the latest
 * one again. `input_hash` = SHA-256 of the engine input (data + assumptions + engine version). `result` is the
 * response the app received. Deleted after 30 days by the maintenance job, and with the user.
 *
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const up = async (knex) => {
	await knex.schema.createTable('risk_analyses', (table) => {
		table.uuid('id').primary(); // UUID v7
		table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
		table.text('input_hash').notNullable();
		table.text('language').notNullable();
		table.text('engine_version').notNullable();
		table.jsonb('result').notNullable();
		table.timestamp('created_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.unique(['user_id', 'input_hash', 'language'], { indexName: 'uq_risk_analyses_user_input_language' });
		table.index(['user_id', 'created_at'], 'idx_risk_analyses_user_created_at');
		table.index(['created_at'], 'idx_risk_analyses_created_at'); // cleanup
		table.check("input_hash ~ '^[0-9a-f]{64}$'", [], 'check_risk_analyses_input_hash');
		table.check("language IN ('en', 'fil')", [], 'check_risk_analyses_language');
	});
};

/**
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const down = async (knex) => {
	await knex.schema.dropTable('risk_analyses');
};
