/**
 * Mirrors the app's plan tables: `monthly_budget_allocations` and `goals`. Funding is assigned from the money bag;
 * spending is never stored (see the category_monthly_spending view).
 *
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const up = async (knex) => {
	await knex.schema.createTable('monthly_budget_allocations', (table) => {
		table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
		table.uuid('id').notNullable();
		table.uuid('category_id').notNullable();
		table.text('category_type').notNullable().defaultTo('expense');
		table.text('month').notNullable(); // 'YYYY-MM'
		table.bigint('amount_funded').notNullable().defaultTo(0);
		table.integer('version').notNullable().defaultTo(0);
		table.timestamp('created_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.timestamp('updated_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.primary(['user_id', 'id']);
		table.unique(['user_id', 'category_id', 'month'], { indexName: 'uq_monthly_budget_allocations_category_month' });
		table.foreign(['user_id', 'category_id', 'category_type']).references(['user_id', 'id', 'type']).inTable('categories').onUpdate('CASCADE').onDelete('CASCADE');
		table.check("category_type = 'expense'", [], 'check_monthly_budget_allocations_category_type');
		table.check("month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'", [], 'check_monthly_budget_allocations_month');
		table.check('amount_funded >= 0', [], 'check_monthly_budget_allocations_amount_funded');
		table.check('version >= 0', [], 'check_monthly_budget_allocations_version');
	});

	// `variable` goals have only a target; `fixed` goals also have a contribution schedule (start date, period, term).
	await knex.schema.createTable('goals', (table) => {
		table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
		table.uuid('id').notNullable();
		table.text('type').notNullable();
		table.text('name').notNullable();
		table.text('icon').notNullable();
		table.bigint('color').notNullable();
		table.bigint('amount_funded').notNullable().defaultTo(0);
		table.bigint('target_amount').notNullable();
		table.date('initial_date');
		table.text('contribution_period');
		table.smallint('first_day_of_semi_monthly');
		table.smallint('second_day_of_semi_monthly');
		table.integer('goal_term_in_months');
		table.date('achieved_at');
		table.integer('version').notNullable().defaultTo(0);
		table.timestamp('created_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.timestamp('updated_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.primary(['user_id', 'id']);
		table.check("type IN ('variable', 'fixed')", [], 'check_goals_type');
		table.check('length(btrim(name)) > 0', [], 'check_goals_name');
		table.check('color BETWEEN 0 AND 4294967295', [], 'check_goals_color');
		table.check('amount_funded >= 0', [], 'check_goals_amount_funded');
		table.check('target_amount > 0', [], 'check_goals_target_amount');
		table.check("contribution_period IN ('weekly', 'bi_weekly', 'semi_monthly', 'monthly')", [], 'check_goals_contribution_period');
		table.check('goal_term_in_months > 0', [], 'check_goals_goal_term_in_months');
		table.check('version >= 0', [], 'check_goals_version');
		table.check(
			`(type = 'fixed' AND initial_date IS NOT NULL AND contribution_period IS NOT NULL AND goal_term_in_months IS NOT NULL) OR
			(type = 'variable' AND initial_date IS NULL AND contribution_period IS NULL AND goal_term_in_months IS NULL)`,
			[],
			'check_goals_fixed_attributes'
		);
		table.check(
			`(contribution_period = 'semi_monthly' AND first_day_of_semi_monthly IS NOT NULL AND second_day_of_semi_monthly IS NOT NULL
				AND first_day_of_semi_monthly BETWEEN 1 AND 31 AND second_day_of_semi_monthly BETWEEN 1 AND 31
				AND first_day_of_semi_monthly < second_day_of_semi_monthly) OR
			((contribution_period IS NULL OR contribution_period <> 'semi_monthly') AND first_day_of_semi_monthly IS NULL AND second_day_of_semi_monthly IS NULL)`,
			[],
			'check_goals_semi_monthly_days'
		);
	});
};

/**
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const down = async (knex) => {
	await knex.schema.dropTable('goals');
	await knex.schema.dropTable('monthly_budget_allocations');
};
