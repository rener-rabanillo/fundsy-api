/**
 * Mirrors the app's `scheduled_transactions`, `transactions` and `transfers` tables.
 *
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const up = async (knex) => {
	// Rules that create transactions automatically. A NULL posting_cycle is a one-time schedule (a future-dated
	// transaction). start_at / next_occurrence_at are local date-times: every occurrence keeps the start's time of
	// day. next_occurrence_at is NULL (and is_active false) once the schedule has finished.
	await knex.schema.createTable('scheduled_transactions', (table) => {
		table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
		table.uuid('id').notNullable();
		table.text('type').notNullable();
		table.uuid('source_account_id');
		table.uuid('destination_account_id');
		table.uuid('category_id');
		table.text('description').notNullable();
		table.bigint('amount').notNullable();
		table.text('note');
		table.text('posting_cycle');
		table.smallint('first_day_of_semi_monthly');
		table.smallint('second_day_of_semi_monthly');
		table.timestamp('start_at', { useTz: false, precision: 0 }).notNullable();
		table.date('end_date');
		table.timestamp('next_occurrence_at', { useTz: false, precision: 0 });
		table.boolean('is_active').notNullable().defaultTo(true);
		table.integer('version').notNullable().defaultTo(0);
		table.timestamp('created_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.timestamp('updated_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.primary(['user_id', 'id']);
		table.foreign(['user_id', 'source_account_id']).references(['user_id', 'id']).inTable('accounts').onUpdate('CASCADE').onDelete('CASCADE');
		table.foreign(['user_id', 'destination_account_id']).references(['user_id', 'id']).inTable('accounts').onUpdate('CASCADE').onDelete('CASCADE');
		table.foreign(['user_id', 'category_id']).references(['user_id', 'id']).inTable('categories').onUpdate('CASCADE').onDelete('RESTRICT');
		table.index(['user_id', 'is_active', 'next_occurrence_at'], 'idx_scheduled_transactions_next_occurrence');
		table.check("type IN ('inflow', 'outflow', 'transfer')", [], 'check_scheduled_transactions_type');
		table.check(
			`(type = 'inflow' AND source_account_id IS NULL AND destination_account_id IS NOT NULL AND category_id IS NOT NULL) OR
			(type = 'outflow' AND source_account_id IS NOT NULL AND destination_account_id IS NULL AND category_id IS NOT NULL) OR
			(type = 'transfer' AND source_account_id IS NOT NULL AND destination_account_id IS NOT NULL AND source_account_id <> destination_account_id)`,
			[],
			'check_scheduled_transactions_type_validation'
		);
		table.check('amount > 0', [], 'check_scheduled_transactions_amount');
		table.check("posting_cycle IN ('daily', 'weekly', 'bi_weekly', 'semi_monthly', 'monthly', 'quarterly', 'semi_annually', 'annually')", [], 'check_scheduled_transactions_posting_cycle');
		table.check(
			`(posting_cycle = 'semi_monthly' AND first_day_of_semi_monthly IS NOT NULL AND second_day_of_semi_monthly IS NOT NULL
				AND first_day_of_semi_monthly BETWEEN 1 AND 31 AND second_day_of_semi_monthly BETWEEN 1 AND 31
				AND first_day_of_semi_monthly < second_day_of_semi_monthly) OR
			((posting_cycle IS NULL OR posting_cycle <> 'semi_monthly') AND first_day_of_semi_monthly IS NULL AND second_day_of_semi_monthly IS NULL)`,
			[],
			'check_scheduled_transactions_semi_monthly_days'
		);
		table.check('end_date IS NULL OR (posting_cycle IS NOT NULL AND end_date >= start_at::date)', [], 'check_scheduled_transactions_end_date');
		table.check('version >= 0', [], 'check_scheduled_transactions_version');
	});

	// Exactly one of debit (money out) / credit (money in).
	// kind: standard (category required) | opening_balance (uncategorized, at most one per account) | transfer (a leg of `transfers`).
	// Automated rows carry automation_type + automation_fingerprint (SHA-256 hex) and their id is a UUID v5 of the
	// fingerprint, so devices posting the same automated transaction offline produce the same row. Imported statement
	// rows work the same way with import_fingerprint.
	await knex.schema.createTable('transactions', (table) => {
		table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
		table.uuid('id').notNullable();
		table.uuid('account_id').notNullable();
		table.uuid('category_id');
		table.text('kind').notNullable().defaultTo('standard');
		table.timestamp('occurred_at', { useTz: false, precision: 0 }).notNullable();
		table.text('description').notNullable();
		table.bigint('debit');
		table.bigint('credit');
		table.text('note');
		table.text('automation_type');
		table.text('automation_fingerprint');
		table.uuid('scheduled_transaction_id');
		table.integer('version').notNullable().defaultTo(0);
		table.timestamp('created_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.timestamp('updated_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.text('import_fingerprint');
		table.primary(['user_id', 'id']);
		// UNIQUE treats NULLs as distinct, so these only bind rows that have a fingerprint.
		table.unique(['user_id', 'automation_fingerprint'], { indexName: 'uq_transactions_automation_fingerprint' });
		table.unique(['user_id', 'import_fingerprint'], { indexName: 'uq_transactions_import_fingerprint' });
		table.foreign(['user_id', 'account_id']).references(['user_id', 'id']).inTable('accounts').onUpdate('CASCADE').onDelete('RESTRICT');
		table.foreign(['user_id', 'category_id']).references(['user_id', 'id']).inTable('categories').onUpdate('CASCADE').onDelete('RESTRICT');
		table.index(['user_id', 'account_id', 'occurred_at'], 'idx_transactions_account_occurred_at');
		table.index(['user_id', 'category_id', 'occurred_at'], 'idx_transactions_category_occurred_at');
		table.index(['user_id', 'scheduled_transaction_id'], 'idx_transactions_scheduled_transaction_id');
		table.check("kind IN ('standard', 'opening_balance', 'transfer')", [], 'check_transactions_kind');
		table.check(
			`(debit IS NOT NULL AND debit > 0 AND credit IS NULL) OR
			(credit IS NOT NULL AND credit > 0 AND debit IS NULL)`,
			[],
			'check_transactions_amount'
		);
		table.check(
			`(kind = 'standard' AND category_id IS NOT NULL) OR
			(kind = 'opening_balance' AND category_id IS NULL) OR
			(kind = 'transfer')`,
			[],
			'check_transactions_category'
		);
		table.check("automation_type IN ('earned_interest', 'scheduled_transaction')", [], 'check_transactions_automation_type');
		table.check(
			`(automation_type IS NULL AND automation_fingerprint IS NULL AND scheduled_transaction_id IS NULL) OR
			(automation_type = 'earned_interest' AND automation_fingerprint IS NOT NULL AND scheduled_transaction_id IS NULL AND kind = 'standard') OR
			(automation_type = 'scheduled_transaction' AND automation_fingerprint IS NOT NULL AND kind <> 'opening_balance')`,
			[],
			'check_transactions_automation'
		);
		table.check("import_fingerprint IS NULL OR (kind = 'standard' AND automation_type IS NULL)", [], 'check_transactions_import_fingerprint');
		table.check('version >= 0', [], 'check_transactions_version');
	});

	// Only scheduled_transaction_id is nulled when its schedule is deleted: a plain ON DELETE SET NULL on this
	// composite key would also null user_id. The column list needs PostgreSQL 15+, which Knex's builder can't express.
	await knex.raw(`
		ALTER TABLE transactions
		ADD CONSTRAINT transactions_user_id_scheduled_transaction_id_foreign
		FOREIGN KEY (user_id, scheduled_transaction_id) REFERENCES scheduled_transactions (user_id, id)
		ON UPDATE CASCADE ON DELETE SET NULL (scheduled_transaction_id)
	`);
	await knex.raw("CREATE UNIQUE INDEX uq_transactions_opening_balance ON transactions (user_id, account_id) WHERE kind = 'opening_balance'");

	// Links the two legs of a transfer: source = debit leg, destination = credit leg. Deleting a leg deletes the link.
	await knex.schema.createTable('transfers', (table) => {
		table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
		table.uuid('id').notNullable();
		table.uuid('source_transaction_id').notNullable();
		table.uuid('destination_transaction_id').notNullable();
		table.integer('version').notNullable().defaultTo(0);
		table.timestamp('created_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.timestamp('updated_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.primary(['user_id', 'id']);
		table.unique(['user_id', 'source_transaction_id'], { indexName: 'uq_transfers_source_transaction_id' });
		table.unique(['user_id', 'destination_transaction_id'], { indexName: 'uq_transfers_destination_transaction_id' });
		table.foreign(['user_id', 'source_transaction_id']).references(['user_id', 'id']).inTable('transactions').onUpdate('CASCADE').onDelete('CASCADE');
		table.foreign(['user_id', 'destination_transaction_id']).references(['user_id', 'id']).inTable('transactions').onUpdate('CASCADE').onDelete('CASCADE');
		table.check('source_transaction_id <> destination_transaction_id', [], 'check_transfers_distinct_legs');
		table.check('version >= 0', [], 'check_transfers_version');
	});
};

/**
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const down = async (knex) => {
	await knex.schema.dropTable('transfers');
	await knex.schema.dropTable('transactions');
	await knex.schema.dropTable('scheduled_transactions');
};
