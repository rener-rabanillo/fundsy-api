/**
 * Derived values, never stored: the app's `all_accounts`, `category_monthly_spending` and `money_bag` views,
 * grouped by user. Always query them with WHERE user_id = ?.
 *
 * SUM(bigint) returns numeric in PostgreSQL, so sums are cast back to bigint.
 *
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const up = async (knex) => {
	// Accounts flattened with their subtype details, derived balance and on-budget flag.
	await knex.raw(`
		CREATE VIEW all_accounts AS
		SELECT
			a.user_id, a.id, a.type, a.name, a.icon, a.color, a.is_closed, a.version, a.created_at, a.updated_at,
			a.type IN ('cash', 'credit') AS is_on_budget,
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
	`);

	// Net spending per expense category per month on on-budget accounts. Refunds (credits) reduce spending.
	await knex.raw(`
		CREATE VIEW category_monthly_spending AS
		SELECT
			t.user_id,
			t.category_id,
			to_char(t.occurred_at, 'YYYY-MM') AS month,
			(COALESCE(SUM(t.debit), 0) - COALESCE(SUM(t.credit), 0))::bigint AS amount_spent
		FROM transactions t
		JOIN accounts a ON a.user_id = t.user_id AND a.id = t.account_id
		JOIN categories c ON c.user_id = t.user_id AND c.id = t.category_id
		WHERE a.type IN ('cash', 'credit') AND c.type = 'expense'
		GROUP BY t.user_id, t.category_id, to_char(t.occurred_at, 'YYYY-MM')
	`);

	// Money available to assign: income-categorized or opening-balance credits into on-budget cash accounts
	// (transfers between on-budget accounts are uncategorized, so excluded), minus all budget and goal funding.
	await knex.raw(`
		CREATE VIEW money_bag AS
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
				- (SELECT COALESCE(SUM(m.amount_funded), 0) FROM monthly_budget_allocations m WHERE m.user_id = u.id)
				- (SELECT COALESCE(SUM(g.amount_funded), 0) FROM goals g WHERE g.user_id = u.id)
			)::bigint AS amount
		FROM users u
	`);
};

/**
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const down = async (knex) => {
	await knex.raw('DROP VIEW money_bag');
	await knex.raw('DROP VIEW category_monthly_spending');
	await knex.raw('DROP VIEW all_accounts');
};
