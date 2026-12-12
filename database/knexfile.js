import path from 'node:path';

const base = {
	client: 'pg',
	connection: process.env.DATABASE_URL,
	pool: {
		min: 0,
		max: 10,
		// UTC sessions: now() and timestamptz output are UTC, whatever the server's own time zone is.
		afterCreate: (connection, done) => {
			connection.query("SET TIME ZONE 'UTC';", (error) => done(error, connection));
		}
	},
	migrations: {
		directory: path.join(import.meta.dirname, 'migrations'),
		tableName: 'migrations'
	}
};

/**
 * @type { Object.<string, import("knex").Knex.Config> }
 */
const config = {
	// Set KNEX_DEBUG=true to print every query. It prints the bindings too (users' financial data): never against real data.
	development: { ...base, debug: process.env.KNEX_DEBUG === 'true' },
	test: base,
	staging: base,
	production: base
};

export default config;
