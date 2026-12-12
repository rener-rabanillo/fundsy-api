/**
 * Mirrors the app's `categories`, `accounts` and account subtype tables
 * (../fundsy/lib/core/database/database_schema.dart, version 3).
 *
 * Every synced table is keyed by (user_id, id): ids are made by the app, and default categories have the same
 * UUID v5 for every user. Foreign keys include user_id, so a row can only reference rows of the same user.
 *
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const up = async (knex) => {
	await knex.schema.createTable('categories', (table) => {
		table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
		table.uuid('id').notNullable();
		table.text('type').notNullable();
		table.text('name').notNullable();
		table.text('icon').notNullable();
		table.bigint('color').notNullable(); // ARGB, up to 4294967295: too big for integer
		table.boolean('is_hidden').notNullable().defaultTo(false);
		table.integer('version').notNullable().defaultTo(0);
		table.timestamp('created_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.timestamp('updated_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.primary(['user_id', 'id']);
		table.unique(['user_id', 'id', 'type'], { indexName: 'uq_categories_user_id_id_type' }); // discriminator FK target
		table.check("type IN ('income', 'expense')", [], 'check_categories_type');
		table.check('length(btrim(name)) > 0', [], 'check_categories_name');
		table.check('color BETWEEN 0 AND 4294967295', [], 'check_categories_color');
		table.check('version >= 0', [], 'check_categories_version');
	});

	// On-budget: cash, credit. Off-budget: asset, liability, loan. The balance is never stored (see all_accounts).
	await knex.schema.createTable('accounts', (table) => {
		table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
		table.uuid('id').notNullable();
		table.text('type').notNullable();
		table.text('name').notNullable();
		table.text('icon').notNullable();
		table.bigint('color').notNullable();
		table.boolean('is_closed').notNullable().defaultTo(false);
		table.integer('version').notNullable().defaultTo(0);
		table.timestamp('created_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.timestamp('updated_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.primary(['user_id', 'id']);
		table.unique(['user_id', 'id', 'type'], { indexName: 'uq_accounts_user_id_id_type' });
		table.check("type IN ('cash', 'credit', 'asset', 'liability', 'loan')", [], 'check_accounts_type');
		table.check('length(btrim(name)) > 0', [], 'check_accounts_name');
		table.check('color BETWEEN 0 AND 4294967295', [], 'check_accounts_color');
		table.check('version >= 0', [], 'check_accounts_version');
	});

	// `cash` (on-budget) and `asset` (off-budget). The interest columns are all-or-nothing: all NULL = physical
	// cash, all set = demand deposit. earned_interest_enabled only says whether interest is posted automatically.
	await knex.schema.createTable('cash_accounts', (table) => {
		table.uuid('user_id').notNullable();
		table.uuid('account_id').notNullable();
		table.text('account_type').notNullable();
		table.boolean('earned_interest_enabled').notNullable().defaultTo(false);
		table.decimal('annual_interest_rate', 9, 6);
		table.decimal('withholding_tax', 9, 6);
		table.bigint('required_daily_balance');
		table.text('day_count_convention');
		table.text('payout_cycle');
		table.date('interest_start_date');
		table.uuid('interest_category_id');
		table.text('interest_category_type').notNullable().defaultTo('income');
		table.primary(['user_id', 'account_id']);
		table.foreign(['user_id', 'account_id', 'account_type']).references(['user_id', 'id', 'type']).inTable('accounts').onUpdate('CASCADE').onDelete('CASCADE');
		table.foreign(['user_id', 'interest_category_id', 'interest_category_type']).references(['user_id', 'id', 'type']).inTable('categories').onUpdate('CASCADE').onDelete('RESTRICT');
		table.check("account_type IN ('cash', 'asset')", [], 'check_cash_accounts_account_type');
		table.check("interest_category_type = 'income'", [], 'check_cash_accounts_interest_category_type');
		table.check('annual_interest_rate BETWEEN 0 AND 100', [], 'check_cash_accounts_annual_interest_rate');
		table.check('withholding_tax BETWEEN 0 AND 100', [], 'check_cash_accounts_withholding_tax');
		table.check('required_daily_balance >= 0', [], 'check_cash_accounts_required_daily_balance');
		table.check("day_count_convention IN ('actual_360', 'actual_365', 'actual_actual')", [], 'check_cash_accounts_day_count_convention');
		table.check("payout_cycle IN ('daily', 'monthly', 'quarterly', 'semi_annually', 'annually')", [], 'check_cash_accounts_payout_cycle');
		table.check(
			`(earned_interest_enabled = false AND annual_interest_rate IS NULL AND withholding_tax IS NULL AND required_daily_balance IS NULL
				AND day_count_convention IS NULL AND payout_cycle IS NULL AND interest_start_date IS NULL AND interest_category_id IS NULL) OR
			(annual_interest_rate IS NOT NULL AND withholding_tax IS NOT NULL AND required_daily_balance IS NOT NULL
				AND day_count_convention IS NOT NULL AND payout_cycle IS NOT NULL AND interest_start_date IS NOT NULL AND interest_category_id IS NOT NULL)`,
			[],
			'check_cash_accounts_earned_interest_attributes'
		);
	});

	// The billing due date is derived: statement day + grace period.
	await knex.schema.createTable('credit_accounts', (table) => {
		table.uuid('user_id').notNullable();
		table.uuid('account_id').notNullable();
		table.text('account_type').notNullable().defaultTo('credit');
		table.bigint('credit_limit').notNullable();
		table.smallint('statement_day').notNullable();
		table.smallint('payment_grace_period').notNullable();
		table.primary(['user_id', 'account_id']);
		table.foreign(['user_id', 'account_id', 'account_type']).references(['user_id', 'id', 'type']).inTable('accounts').onUpdate('CASCADE').onDelete('CASCADE');
		table.check("account_type = 'credit'", [], 'check_credit_accounts_account_type');
		table.check('credit_limit > 0', [], 'check_credit_accounts_credit_limit');
		table.check('statement_day BETWEEN 1 AND 31', [], 'check_credit_accounts_statement_day');
		table.check('payment_grace_period BETWEEN 1 AND 31', [], 'check_credit_accounts_payment_grace_period');
	});

	// General debts (e.g. owed to family or friends).
	await knex.schema.createTable('liability_accounts', (table) => {
		table.uuid('user_id').notNullable();
		table.uuid('account_id').notNullable();
		table.text('account_type').notNullable().defaultTo('liability');
		table.date('due_date');
		table.primary(['user_id', 'account_id']);
		table.foreign(['user_id', 'account_id', 'account_type']).references(['user_id', 'id', 'type']).inTable('accounts').onUpdate('CASCADE').onDelete('CASCADE');
		table.check("account_type = 'liability'", [], 'check_liability_accounts_account_type');
	});

	// Amortized debts. principal_amount is the original amount borrowed; the outstanding balance comes from transactions.
	await knex.schema.createTable('loan_accounts', (table) => {
		table.uuid('user_id').notNullable();
		table.uuid('account_id').notNullable();
		table.text('account_type').notNullable().defaultTo('loan');
		table.bigint('principal_amount').notNullable();
		table.date('initial_date').notNullable();
		table.decimal('annual_contractual_rate', 9, 6).notNullable();
		table.integer('loan_term_in_months').notNullable();
		table.text('payment_cycle').notNullable();
		table.smallint('first_day_of_semi_monthly');
		table.smallint('second_day_of_semi_monthly');
		table.primary(['user_id', 'account_id']);
		table.foreign(['user_id', 'account_id', 'account_type']).references(['user_id', 'id', 'type']).inTable('accounts').onUpdate('CASCADE').onDelete('CASCADE');
		table.check("account_type = 'loan'", [], 'check_loan_accounts_account_type');
		table.check('principal_amount > 0', [], 'check_loan_accounts_principal_amount');
		table.check('annual_contractual_rate BETWEEN 0 AND 100', [], 'check_loan_accounts_annual_contractual_rate');
		table.check('loan_term_in_months > 0', [], 'check_loan_accounts_loan_term_in_months');
		table.check("payment_cycle IN ('weekly', 'bi_weekly', 'semi_monthly', 'monthly')", [], 'check_loan_accounts_payment_cycle');
		table.check(
			`(payment_cycle = 'semi_monthly' AND first_day_of_semi_monthly IS NOT NULL AND second_day_of_semi_monthly IS NOT NULL
				AND first_day_of_semi_monthly BETWEEN 1 AND 31 AND second_day_of_semi_monthly BETWEEN 1 AND 31
				AND first_day_of_semi_monthly < second_day_of_semi_monthly) OR
			(payment_cycle <> 'semi_monthly' AND first_day_of_semi_monthly IS NULL AND second_day_of_semi_monthly IS NULL)`,
			[],
			'check_loan_accounts_semi_monthly_days'
		);
	});
};

/**
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const down = async (knex) => {
	await knex.schema.dropTable('loan_accounts');
	await knex.schema.dropTable('liability_accounts');
	await knex.schema.dropTable('credit_accounts');
	await knex.schema.dropTable('cash_accounts');
	await knex.schema.dropTable('accounts');
	await knex.schema.dropTable('categories');
};
