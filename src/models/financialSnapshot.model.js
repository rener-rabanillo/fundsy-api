import knex from '../config/database.js';

// Read-only queries behind the assistant chat (chat.service.js): one user's financial picture, read from the synced
// tables and the derived views. Every query is scoped by `user_id`, so nothing of another user can reach the prompt.
// Only the fields the assistant needs are selected: names, types, amounts and dates. No ids, notes, icons or colors.
// Money stays in integer minor units (bigint → Number); sums are cast back to bigint in SQL.

/** Every account with its derived balance, open accounts first. */
const findAccounts = async (userId, db = knex) =>
	db('all_accounts')
		.where({ user_id: userId })
		.select(
			'name',
			'type',
			'is_closed',
			'is_on_budget',
			'balance',
			'credit_limit',
			'statement_day',
			'payment_grace_period',
			'due_date',
			'principal_amount',
			'annual_contractual_rate',
			'loan_term_in_months',
			'payment_cycle',
			'earned_interest_enabled',
			'annual_interest_rate'
		)
		.orderBy([{ column: 'is_closed' }, { column: 'is_on_budget', order: 'desc' }, { column: 'name' }]);

/** Money available to assign to budgets and goals (0 for a user with no data). */
const findMoneyBag = async (userId, db = knex) => {
	const row = await db('money_bag').where({ user_id: userId }).first('amount');
	return row?.amount ?? 0;
};

/**
 * Income received and expenses spent per month from `fromMonth` ('YYYY-MM') on: categorized entries on every account,
 * never transfers (the app's Home reports rule, `loadReportEntries`, user 2026-12-25: a credit card payment would count
 * its purchases twice). Refunds lower spending; opening balances count as neither.
 *
 * @returns {Promise<{ month: string, received: number, spent: number }[]>} oldest month first
 */
const findMonthlyTotals = async (userId, fromMonth, db = knex) => {
	const rows = await db('transactions as t')
		.join('categories as c', function () {
			this.on('c.user_id', 't.user_id').andOn('c.id', 't.category_id');
		})
		.where('t.user_id', userId)
		.whereNot('t.kind', 'transfer')
		.andWhere('t.occurred_at', '>=', knex.raw("to_date(?, 'YYYY-MM')", [fromMonth]))
		.groupByRaw("to_char(t.occurred_at, 'YYYY-MM')")
		.orderBy('month')
		.select(
			knex.raw("to_char(t.occurred_at, 'YYYY-MM') AS month"),
			knex.raw("COALESCE(SUM(t.credit) FILTER (WHERE c.type = 'income'), 0) - COALESCE(SUM(t.debit) FILTER (WHERE c.type = 'income'), 0) AS received"),
			knex.raw("COALESCE(SUM(t.debit) FILTER (WHERE c.type = 'expense'), 0) - COALESCE(SUM(t.credit) FILTER (WHERE c.type = 'expense'), 0) AS spent")
		);
	return rows.map((row) => ({ month: row.month, received: Number(row.received), spent: Number(row.spent) }));
};

/**
 * SQL for the first month of category `c`'s current budget period as seen from the month bound to `?`: the month the
 * budget was added (its first row, or the first one after its latest removal up to then; '9999-99' when there is none),
 * so earlier spending isn't charged to it. Same rule as the app's `DatabaseSchema.budgetPeriodStart`.
 */
const budgetPeriodStart = `COALESCE((
	SELECT MIN(s1.month) FROM monthly_budget_allocations s1
	WHERE s1.user_id = c.user_id AND s1.category_id = c.id AND NOT s1.ends_budget AND s1.month > COALESCE((
		SELECT MAX(e1.month) FROM monthly_budget_allocations e1
		WHERE e1.user_id = c.user_id AND e1.category_id = c.id AND e1.ends_budget AND e1.month <= ?
	), '')
), '9999-99')`;

/**
 * Each expense category's budget for `month`: funded this month, carry-over from earlier months of the budget's
 * current period (earlier funding − leftovers a removal gave back − earlier spending; negative = overdraft) and spent
 * this month. `has_budget`: the category is a budget in `month` (its latest row up to then doesn't end it); the others
 * only have spending. Categories with nothing to show are left out.
 *
 * @returns {Promise<{ name: string, is_hidden: boolean, has_budget: boolean, funded: number, carry_over: number, spent: number, remaining: number }[]>}
 */
const findBudgets = async (userId, month, db = knex) => {
	const rows = await db
		.select('*', knex.raw('(funded + carry_over - spent)::bigint AS remaining'))
		.from(
			db('categories as c')
				.where({ 'c.user_id': userId, 'c.type': 'expense' })
				.select(
					'c.name',
					'c.is_hidden',
					knex.raw(
						'COALESCE((SELECT NOT m.ends_budget FROM monthly_budget_allocations m WHERE m.user_id = c.user_id AND m.category_id = c.id AND m.month <= ? ORDER BY m.month DESC LIMIT 1), false) AS has_budget',
						[month]
					),
					knex.raw('COALESCE((SELECT SUM(m.amount_funded) FROM monthly_budget_allocations m WHERE m.user_id = c.user_id AND m.category_id = c.id AND m.month = ?), 0)::bigint AS funded', [month]),
					knex.raw(
						`(COALESCE((SELECT SUM(CASE WHEN m.month < ? THEN m.amount_funded ELSE 0 END - m.amount_released) FROM monthly_budget_allocations m WHERE m.user_id = c.user_id AND m.category_id = c.id AND m.month <= ? AND m.month >= ${budgetPeriodStart}), 0)
						- COALESCE((SELECT SUM(s.amount_spent) FROM category_monthly_spending s WHERE s.user_id = c.user_id AND s.category_id = c.id AND s.month < ? AND s.month >= ${budgetPeriodStart}), 0))::bigint AS carry_over`,
						[month, month, month, month, month]
					),
					knex.raw('COALESCE((SELECT SUM(s.amount_spent) FROM category_monthly_spending s WHERE s.user_id = c.user_id AND s.category_id = c.id AND s.month = ?), 0)::bigint AS spent', [month])
				)
				.as('b')
		)
		.whereRaw('funded <> 0 OR carry_over <> 0 OR spent <> 0')
		.orderBy([{ column: 'spent', order: 'desc' }, { column: 'name' }]);
	return rows.map((row) => ({ ...row, funded: Number(row.funded), carry_over: Number(row.carry_over), spent: Number(row.spent), remaining: Number(row.remaining) }));
};

/** Every goal, unreached ones first. */
const findGoals = async (userId, db = knex) =>
	db('goals')
		.where({ user_id: userId })
		.select('name', 'type', 'amount_funded', 'target_amount', 'initial_date', 'contribution_period', 'goal_term_in_months', 'achieved_at')
		.orderByRaw('achieved_at IS NOT NULL, name');

/**
 * The latest transactions, newest first, with their account and category names.
 *
 * @param {string} userId
 * @param {number} limit
 */
const findRecentTransactions = async (userId, limit, db = knex) =>
	db('transactions as t')
		.join('accounts as a', function () {
			this.on('a.user_id', 't.user_id').andOn('a.id', 't.account_id');
		})
		.leftJoin('categories as c', function () {
			this.on('c.user_id', 't.user_id').andOn('c.id', 't.category_id');
		})
		.where('t.user_id', userId)
		.select('t.occurred_at', 't.description', 't.kind', 't.debit', 't.credit', 'a.name as account', 'c.name as category', 'c.type as category_type')
		.orderBy([
			{ column: 't.occurred_at', order: 'desc' },
			{ column: 't.id', order: 'desc' }
		])
		.limit(limit);

/**
 * Active scheduled transactions (bills, salaries, subscriptions), soonest first.
 *
 * @param {string} userId
 * @param {number} limit
 */
const findUpcomingSchedules = async (userId, limit, db = knex) =>
	db('scheduled_transactions as s')
		.leftJoin('categories as c', function () {
			this.on('c.user_id', 's.user_id').andOn('c.id', 's.category_id');
		})
		.where({ 's.user_id': userId, 's.is_active': true })
		.whereNotNull('s.next_occurrence_at')
		.select('s.type', 's.description', 's.amount', 's.posting_cycle', 's.next_occurrence_at', 's.end_date', 'c.name as category')
		.orderBy('s.next_occurrence_at')
		.limit(limit);

/** The user's name and app preferences (currency and language), or nulls when not synced yet. */
const findProfile = async (userId, db = knex) =>
	(await db('users as u').leftJoin('user_preferences as p', 'p.user_id', 'u.id').where('u.id', userId).first('u.name', 'p.currency_code', 'p.language')) ?? null;

export { findAccounts, findMoneyBag, findMonthlyTotals, findBudgets, findGoals, findRecentTransactions, findUpcomingSchedules, findProfile };
