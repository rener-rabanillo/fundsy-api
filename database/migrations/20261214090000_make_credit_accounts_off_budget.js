/**
 * Credit accounts leave the budget (user, 2026-12-14): only `cash` accounts are on-budget, like the app's views
 * since its schema version 5. `asset` (a cash or bank account left out of the budget), `credit`, `liability` and
 * `loan` count towards net worth only. `money_bag` already counted `cash` accounts only, so it doesn't change.
 *
 * `CREATE OR REPLACE VIEW` keeps every column, its name, order and type, so nothing that reads the views breaks.
 *
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const up = async (knex) => {
	await knex.raw(allAccountsView("a.type = 'cash'"));
	await knex.raw(categoryMonthlySpendingView("a.type = 'cash'"));
};

/**
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const down = async (knex) => {
	await knex.raw(allAccountsView("a.type IN ('cash', 'credit')"));
	await knex.raw(categoryMonthlySpendingView("a.type IN ('cash', 'credit')"));
};

/** `all_accounts` with `onBudget` as its on-budget condition. The rest is 20261212090500_create_views.js's. */
const allAccountsView = (onBudget) => `
	CREATE OR REPLACE VIEW all_accounts AS
	SELECT
		a.user_id, a.id, a.type, a.name, a.icon, a.color, a.is_closed, a.version, a.created_at, a.updated_at,
		${onBudget} AS is_on_budget,
		COALESCE(b.balance, 0)::bigint AS balance,
		ca.earned_interest_enabled, ca.annual_interest_rate, ca.withholding_tax, ca.required_daily_balance,
		ca.day_count_convention, ca.payout_cycle, ca.interest_start_date, ca.interest_category_id,
		cr.credit_limit, cr.statement_day, cr.payment_grace_period,
		li.due_date,
		lo.principal_amount, lo.initial_date, lo.annual_contractual_rate, lo.loan_term_in_months,
		lo.payment_cycle, lo.first_day_of_semi_monthly, lo.second_day_of_semi_monthly
	FROM accounts a
	LEFT JOIN (
		SELECT user_id, account_id, COALESCE(SUM(credit), 0) - COALESCE(SUM(debit), 0) AS balance
		FROM transactions
		GROUP BY user_id, account_id
	) b ON b.user_id = a.user_id AND b.account_id = a.id
	LEFT JOIN cash_accounts ca ON ca.user_id = a.user_id AND ca.account_id = a.id
	LEFT JOIN credit_accounts cr ON cr.user_id = a.user_id AND cr.account_id = a.id
	LEFT JOIN liability_accounts li ON li.user_id = a.user_id AND li.account_id = a.id
	LEFT JOIN loan_accounts lo ON lo.user_id = a.user_id AND lo.account_id = a.id
`;

/** `category_monthly_spending` counting the accounts that match `onBudget`. */
const categoryMonthlySpendingView = (onBudget) => `
	CREATE OR REPLACE VIEW category_monthly_spending AS
	SELECT
		t.user_id,
		t.category_id,
		to_char(t.occurred_at, 'YYYY-MM') AS month,
		(COALESCE(SUM(t.debit), 0) - COALESCE(SUM(t.credit), 0))::bigint AS amount_spent
	FROM transactions t
	JOIN accounts a ON a.user_id = t.user_id AND a.id = t.account_id
	JOIN categories c ON c.user_id = t.user_id AND c.id = t.category_id
	WHERE ${onBudget} AND c.type = 'expense'
	GROUP BY t.user_id, t.category_id, to_char(t.occurred_at, 'YYYY-MM')
`;
