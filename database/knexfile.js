import path from 'node:path';

const base = {
	client: 'pg',
	connection: {
		connectionString: process.env.DATABASE_URL,
		// A connection attempt that stalls is abandoned after 10 s (the pool then tries again) instead of holding the
		// request until the OS gives up on it.
		connectionTimeoutMillis: 10000,
		// Keeps idle connections alive through the network between the service and the database.
		keepAlive: true
	},
	// How long a query waits for a connection, retries included, before failing with an error response.
	acquireConnectionTimeout: 30000,
	pool: {
		min: 0,
		max: 10,
		createRetryIntervalMillis: 500,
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
