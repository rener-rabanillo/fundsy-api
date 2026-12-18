/**
 * A budget can be removed from a month on, keeping earlier months (user, 2026-12-18), like the app's schema
 * version 6. `monthly_budget_allocations` gets:
 * - `ends_budget`: the row ends the budget from its month on (funded 0). A month's budget exists while the
 *   category's latest allocation row up to that month doesn't end it.
 * - `amount_released`: the unspent carry-over the removal gave back to the money bag.
 * `money_bag` adds released amounts back. `CREATE OR REPLACE VIEW` keeps its columns, so nothing that reads it breaks.
 *
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const up = async (knex) => {
	await knex.schema.alterTable('monthly_budget_allocations', (table) => {
		table.boolean('ends_budget').notNullable().defaultTo(false);
		table.bigint('amount_released').notNullable().defaultTo(0);
		table.check('amount_released >= 0', [], 'check_monthly_budget_allocations_amount_released');
	});
	await knex.raw(moneyBagView('m.amount_funded - m.amount_released'));
};

/**
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const down = async (knex) => {
	await knex.raw(moneyBagView('m.amount_funded'));
	await knex.schema.alterTable('monthly_budget_allocations', (table) => {
		table.dropChecks(['check_monthly_budget_allocations_amount_released']);
		table.dropColumn('amount_released');
		table.dropColumn('ends_budget');
	});
};

/** `money_bag` with `budgetFunding` as what each allocation row takes. The rest is 20261212090500_create_views.js's. */
const moneyBagView = (budgetFunding) => `
	CREATE OR REPLACE VIEW money_bag AS
	SELECT
		u.id AS user_id,
		(
			(
				SELECT COALESCE(SUM(t.credit), 0)
				FROM transactions t
				JOIN accounts a ON a.user_id = t.user_id AND a.id = t.account_id
				LEFT JOIN categories c ON c.user_id = t.user_id AND c.id = t.category_id
				WHERE t.user_id = u.id
					AND a.type = 'cash'
					AND t.credit IS NOT NULL
					AND (c.type = 'income' OR t.kind = 'opening_balance')
			)
			- (SELECT COALESCE(SUM(${budgetFunding}), 0) FROM monthly_budget_allocations m WHERE m.user_id = u.id)
			- (SELECT COALESCE(SUM(g.amount_funded), 0) FROM goals g WHERE g.user_id = u.id)
		)::bigint AS amount
	FROM users u
`;
