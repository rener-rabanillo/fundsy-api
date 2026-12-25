import knex from '../config/database.js';

// Read-only queries behind the risk analysis (riskAnalysis.service.js): the numbers the simulation needs, every query
// scoped by `user_id`. Ids are selected so the service can point recommendations at the right record; they never
// reach the engine or DeepSeek (both see short keys). Money stays in integer minor units (bigint → Number).

/** Every account with its derived balance and the subtype details the simulation uses. */
const findAccounts = async (userId, db = knex) => {
	const rows = await db('all_accounts')
		.where({ user_id: userId })
		.select(
			'id',
			'name',
			'type',
			'is_closed',
			'balance',
			'annual_interest_rate',
			'withholding_tax',
			'credit_limit',
			'due_date',
			'principal_amount',
			'initial_date',
			'annual_contractual_rate',
			'loan_term_in_months'
		)
		.orderBy([{ column: 'type' }, { column: 'name' }, { column: 'id' }]);
	// numeric(9,6) rates arrive as strings.
	const rate = (value) => (value === null ? null : Number(value));
	return rows.map((row) => ({
		...row,
		annual_interest_rate: rate(row.annual_interest_rate),
		withholding_tax: rate(row.withholding_tax),
		annual_contractual_rate: rate(row.annual_contractual_rate)
	}));
};

/**
 * Income received per month in [fromMonth, toMonth] ('YYYY-MM'), on every account, income categories only. Transfers are
 * the user's own money moving (or borrowed money arriving), not income: the app's Home reports rule.
 *
 * @returns {Promise<{ month: string, amount: number }[]>}
 */
const findMonthlyIncome = async (userId, fromMonth, toMonth, db = knex) => {
	const rows = await db('transactions as t')
		.join('categories as c', function () {
			this.on('c.user_id', 't.user_id').andOn('c.id', 't.category_id');
		})
		.where({ 't.user_id': userId, 'c.type': 'income' })
		.whereNot('t.kind', 'transfer')
		.andWhereRaw("to_char(t.occurred_at, 'YYYY-MM') BETWEEN ? AND ?", [fromMonth, toMonth])
		.groupByRaw("to_char(t.occurred_at, 'YYYY-MM')")
		.select(knex.raw("to_char(t.occurred_at, 'YYYY-MM') AS month"), knex.raw('(COALESCE(SUM(t.credit), 0) - COALESCE(SUM(t.debit), 0))::bigint AS amount'));
	return rows.map((row) => ({ month: row.month, amount: Number(row.amount) }));
};

/**
 * Net spending per expense category and month in [fromMonth, toMonth], split into on-budget (cash) accounts and the
 * rest (e.g. credit card purchases). Transfers are left out: the engine pays loans, liabilities and cards itself, so
 * counting past payments as spending would charge them twice.
 *
 * @returns {Promise<{ category_id: string, month: string, on_budget: number, off_budget: number }[]>}
 */
const findMonthlySpending = async (userId, fromMonth, toMonth, db = knex) => {
	const spentWhere = (condition) => `(COALESCE(SUM(t.debit) FILTER (WHERE ${condition}), 0) - COALESCE(SUM(t.credit) FILTER (WHERE ${condition}), 0))::bigint`;
	const rows = await db('transactions as t')
		.join('accounts as a', function () {
			this.on('a.user_id', 't.user_id').andOn('a.id', 't.account_id');
		})
		.join('categories as c', function () {
			this.on('c.user_id', 't.user_id').andOn('c.id', 't.category_id');
		})
		.where({ 't.user_id': userId, 'c.type': 'expense' })
		.whereNot('t.kind', 'transfer')
		.andWhereRaw("to_char(t.occurred_at, 'YYYY-MM') BETWEEN ? AND ?", [fromMonth, toMonth])
		.groupByRaw("t.category_id, to_char(t.occurred_at, 'YYYY-MM')")
		.select(
			't.category_id',
			knex.raw("to_char(t.occurred_at, 'YYYY-MM') AS month"),
			knex.raw(`${spentWhere("a.type = 'cash'")} AS on_budget`),
			knex.raw(`${spentWhere("a.type <> 'cash'")} AS off_budget`)
		);
	return rows.map((row) => ({ ...row, on_budget: Number(row.on_budget), off_budget: Number(row.off_budget) }));
};

/** The earliest month with any transaction ('YYYY-MM'), or null. */
const findFirstActivityMonth = async (userId, db = knex) => {
	const row = await db('transactions').where({ user_id: userId }).first(knex.raw("to_char(min(occurred_at), 'YYYY-MM') AS month"));
	return row?.month ?? null;
};

/** Expense categories (hidden ones too: their spending is real) with this month's budget funding. */
const findExpenseCategories = async (userId, month, db = knex) =>
	db('categories as c')
		.leftJoin('monthly_budget_allocations as m', function () {
			this.on('m.user_id', 'c.user_id')
				.andOn('m.category_id', 'c.id')
				.andOn('m.month', knex.raw('?', [month]));
		})
		.where({ 'c.user_id': userId, 'c.type': 'expense' })
		.select('c.id', 'c.name', 'c.is_hidden', knex.raw('COALESCE(m.amount_funded, 0)::bigint AS budget'))
		.orderBy([{ column: 'c.name' }, { column: 'c.id' }]);

/** Goals not reached yet. */
const findOpenGoals = async (userId, db = knex) =>
	db('goals')
		.where({ user_id: userId })
		.whereNull('achieved_at')
		.whereRaw('amount_funded < target_amount')
		.select('id', 'name', 'type', 'amount_funded', 'target_amount', 'initial_date', 'goal_term_in_months')
		.orderBy([{ column: 'created_at' }, { column: 'id' }]);

/** The user's currency and language preferences, or defaults when not synced yet. */
const findPreferences = async (userId, db = knex) => {
	const row = await db('user_preferences').where({ user_id: userId }).first('currency_code', 'language');
	return { currency_code: row?.currency_code ?? 'PHP', language: row?.language ?? 'en' };
};

export { findAccounts, findMonthlyIncome, findMonthlySpending, findFirstActivityMonth, findExpenseCategories, findOpenGoals, findPreferences };
