import knex from '../config/database.js';

/**
 * Builds the data-access functions of a single-table synced entity (keyed by `(user_id, id)`).
 *
 * Every function takes the user id first, so no query can reach another user's rows, and an optional Knex executor
 * last, so a service can run it inside its transaction. Functions take and return records in the wire format; the
 * column map converts them, and keys that aren't in it (including `user_id`) are ignored.
 *
 * @param {{ table: string, columns: Record<string, { parse: Function, format: Function }> }} definition
 */
const defineTable = ({ table, columns }) => {
	const names = Object.keys(columns);

	/** Wire record → row. Only the keys present in `record` are converted. */
	const toRow = (record) => {
		const row = {};
		for (const name of names) {
			if (record[name] !== undefined) {
				row[name] = columns[name].parse(record[name], name);
			}
		}
		return row;
	};

	/** Row → wire record. */
	const toRecord = (row) => (row ? Object.fromEntries(names.map((name) => [name, columns[name].format(row[name])])) : null);

	const scoped = (userId, db) => db(table).where({ user_id: userId });

	const findAll = async (userId, db = knex) => (await scoped(userId, db).select(names).orderBy('id')).map(toRecord);

	const findById = async (userId, id, db = knex) => toRecord(await scoped(userId, db).where({ id }).first(names));

	/** One query for many ids (sync pulls, batch loads). */
	const findByIds = async (userId, ids, db = knex) => (ids.length === 0 ? [] : (await scoped(userId, db).whereIn('id', ids).select(names)).map(toRecord));

	/** Rows matching column values, e.g. `{ category_id }`. Conditions use column names. */
	const findWhere = async (userId, conditions, db = knex) => (await scoped(userId, db).where(conditions).select(names).orderBy('id')).map(toRecord);

	const insert = async (userId, record, db = knex) => {
		const [row] = await db(table)
			.insert({ ...toRow(record), user_id: userId })
			.returning(names);
		return toRecord(row);
	};

	/** Writes the given columns (the id can't change). Returns null when the row doesn't exist. */
	const update = async (userId, id, record, db = knex) => {
		const row = toRow(record);
		delete row.id;
		const [updated] = await scoped(userId, db).where({ id }).update(row).returning(names);
		return toRecord(updated);
	};

	/** Returns the number of rows deleted (0 or 1). */
	const remove = async (userId, id, db = knex) => scoped(userId, db).where({ id }).del();

	return { table, names, toRow, toRecord, findAll, findById, findByIds, findWhere, insert, update, remove };
};

export { defineTable };
