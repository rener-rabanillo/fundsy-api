import knex from '../config/database.js';
import { uuid, text, integer, boolean, rate, date, utc } from './codecs.js';
import { unprocessable } from '../utils/http.error.js';

// The sync entity `account` is one record: the `accounts` columns merged with the columns of the subtype table its
// `type` uses, without the subtype's `account_id` / `account_type` (the app's AccountLocalDatasource._payload).
// Same interface as the single-table models (table.model.js).

const baseColumns = {
	id: uuid,
	type: text,
	name: text,
	icon: text,
	color: integer,
	is_closed: boolean,
	version: integer,
	created_at: utc,
	updated_at: utc
};

const detailColumns = {
	cash_accounts: {
		earned_interest_enabled: boolean,
		annual_interest_rate: rate,
		withholding_tax: rate,
		required_daily_balance: integer,
		day_count_convention: text,
		payout_cycle: text,
		interest_start_date: date,
		interest_category_id: uuid,
		interest_category_type: text
	},
	credit_accounts: {
		credit_limit: integer,
		statement_day: integer,
		payment_grace_period: integer
	},
	liability_accounts: {
		due_date: date
	},
	loan_accounts: {
		principal_amount: integer,
		initial_date: date,
		annual_contractual_rate: rate,
		loan_term_in_months: integer,
		payment_cycle: text,
		first_day_of_semi_monthly: integer,
		second_day_of_semi_monthly: integer
	}
};

const detailTables = { cash: 'cash_accounts', asset: 'cash_accounts', credit: 'credit_accounts', liability: 'liability_accounts', loan: 'loan_accounts' };

// Subtype column names don't overlap, so one LEFT JOIN of all four reads any account.
const aliases = { cash_accounts: 'ca', credit_accounts: 'cr', liability_accounts: 'li', loan_accounts: 'lo' };

/** @returns {string} the subtype table for an account type */
const detailTableFor = (type) => {
	const table = detailTables[type];
	if (!table) {
		throw unprocessable('INVALID_PAYLOAD', 'Invalid value for type.');
	}
	return table;
};

const convert = (columns, record) => {
	const row = {};
	for (const [name, codec] of Object.entries(columns)) {
		if (record[name] !== undefined) {
			row[name] = codec.parse(record[name], name);
		}
	}
	return row;
};

const format = (columns, row) => Object.fromEntries(Object.entries(columns).map(([name, codec]) => [name, codec.format(row[name])]));

/** Joined row → wire record. */
const toRecord = (row) => (row ? { ...format(baseColumns, row), ...format(detailColumns[detailTables[row.type]], row) } : null);

const selectAccounts = (userId, db) => {
	const query = db('accounts as a').where('a.user_id', userId);
	const columns = Object.keys(baseColumns).map((name) => `a.${name}`);
	for (const [table, alias] of Object.entries(aliases)) {
		query.leftJoin(`${table} as ${alias}`, (join) => join.on(`${alias}.user_id`, 'a.user_id').andOn(`${alias}.account_id`, 'a.id'));
		columns.push(...Object.keys(detailColumns[table]).map((name) => `${alias}.${name}`));
	}
	return query.select(columns);
};

const findAll = async (userId, db = knex) => (await selectAccounts(userId, db).orderBy('a.id')).map(toRecord);

const findById = async (userId, id, db = knex) => toRecord(await selectAccounts(userId, db).where('a.id', id).first());

const findByIds = async (userId, ids, db = knex) => (ids.length === 0 ? [] : (await selectAccounts(userId, db).whereIn('a.id', ids)).map(toRecord));

const insertDetail = async (userId, record, db) => {
	const table = detailTableFor(record.type);
	await db(table).insert({ ...convert(detailColumns[table], record), user_id: userId, account_id: record.id, account_type: record.type });
};

/**
 * Inserts the account and its subtype row.
 *
 * @param {string} userId
 * @param {object} record full wire record
 * @param {import('knex').Knex} [db]
 */
const insert = async (userId, record, db = knex) => {
	const base = convert(baseColumns, record);
	detailTableFor(base.type);
	await db('accounts').insert({ ...base, user_id: userId });
	await insertDetail(userId, record, db);
	return findById(userId, base.id, db);
};

/**
 * Writes a full record over the account `id`. When the type moves to another subtype table (e.g. cash → credit),
 * the old subtype row is replaced; between cash and asset (same table) ON UPDATE CASCADE carries the type over.
 * Returns null when the account doesn't exist.
 *
 * @param {string} userId
 * @param {string} id
 * @param {object} record full wire record (the current record merged with the changes)
 * @param {import('knex').Knex} [db]
 */
const update = async (userId, id, record, db = knex) => {
	const current = await db('accounts').where({ user_id: userId, id }).first('type');
	if (!current) {
		return null;
	}
	const base = convert(baseColumns, record);
	delete base.id;
	const oldTable = detailTables[current.type];
	const newTable = detailTableFor(base.type ?? current.type);

	if (oldTable !== newTable) {
		await db(oldTable).where({ user_id: userId, account_id: id }).del();
	}
	await db('accounts').where({ user_id: userId, id }).update(base);
	if (oldTable !== newTable) {
		await insertDetail(userId, { ...record, id, type: base.type }, db);
	} else {
		const detail = convert(detailColumns[newTable], record);
		if (Object.keys(detail).length > 0) {
			await db(newTable).where({ user_id: userId, account_id: id }).update(detail);
		}
	}
	return findById(userId, id, db);
};

/** Deletes the account; its subtype row cascades. Returns the number of accounts deleted (0 or 1). */
const remove = async (userId, id, db = knex) => db('accounts').where({ user_id: userId, id }).del();

export { toRecord, findAll, findById, findByIds, insert, update, remove };
