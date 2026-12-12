/**
 * Server-only sync tables (see .claude/rules/sync.md).
 *
 * - sync_changes: one row per entity the user has ever had, with its latest change number (users.sync_seq),
 *   version and whether it was deleted (the tombstone). A pull reads it with one range scan on (user_id, seq).
 * - sync_operations: pushed outbox operations already applied, so a retried push isn't applied twice.
 *
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const up = async (knex) => {
	await knex.schema.createTable('sync_changes', (table) => {
		table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
		table.text('entity_type').notNullable();
		table.uuid('entity_id').notNullable();
		table.text('operation').notNullable();
		table.integer('version').notNullable();
		table.bigint('seq').notNullable();
		table.timestamp('changed_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.primary(['user_id', 'entity_type', 'entity_id']);
		table.unique(['user_id', 'seq'], { indexName: 'uq_sync_changes_seq' }); // the pull index
		table.check(
			"entity_type IN ('account', 'category', 'budget_allocation', 'goal', 'transaction', 'transfer', 'scheduled_transaction', 'reminder', 'profile', 'preferences')",
			[],
			'check_sync_changes_entity_type'
		);
		table.check("operation IN ('upsert', 'delete')", [], 'check_sync_changes_operation');
		table.check('version >= 0', [], 'check_sync_changes_version');
		table.check('seq > 0', [], 'check_sync_changes_seq');
	});

	await knex.schema.createTable('sync_operations', (table) => {
		table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
		table.uuid('operation_id').notNullable();
		table.timestamp('processed_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.primary(['user_id', 'operation_id']);
		table.index(['processed_at'], 'idx_sync_operations_processed_at'); // pruning
	});
};

/**
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const down = async (knex) => {
	await knex.schema.dropTable('sync_operations');
	await knex.schema.dropTable('sync_changes');
};
