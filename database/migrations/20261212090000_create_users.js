/**
 * Server-only identity tables: users (also the app's `profile` entity), their sessions (refresh tokens)
 * and their app preferences (the app's `preferences` sync entity).
 *
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const up = async (knex) => {
	await knex.schema.createTable('users', (table) => {
		table.uuid('id').primary(); // UUID v7 from the server; the app uses it as its profile id
		table.text('name').notNullable();
		table.text('email').notNullable(); // lower-cased and trimmed by the service
		table.text('password_hash').notNullable(); // bcrypt
		table.integer('version').notNullable().defaultTo(0); // the profile's version
		table.bigint('sync_seq').notNullable().defaultTo(0); // last change number handed out for this user
		table.timestamp('created_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.timestamp('updated_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.unique(['email'], { indexName: 'uq_users_email' });
		table.check('length(btrim(name)) > 0', [], 'check_users_name');
		table.check('version >= 0', [], 'check_users_version');
		table.check('sync_seq >= 0', [], 'check_users_sync_seq');
	});

	// One row per signed-in device. The refresh token is an opaque random string; only its SHA-256 digest is
	// stored, so a leaked table can't be replayed. Rotated on every refresh (the row, and its id, stay).
	await knex.schema.createTable('sessions', (table) => {
		table.uuid('id').primary(); // UUID v7; the access token's `sid` claim
		table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
		table.binary('token_hash').notNullable(); // SHA-256 of the current refresh token
		table.text('user_agent');
		table.timestamp('created_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.timestamp('last_used_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.timestamp('expires_at', { useTz: true, precision: 3 }).notNullable();
		table.unique(['token_hash'], { indexName: 'uq_sessions_token_hash' });
		table.index(['user_id'], 'idx_sessions_user_id');
		table.check('octet_length(token_hash) = 32', [], 'check_sessions_token_hash');
		table.check('expires_at > created_at', [], 'check_sessions_expires_at');
	});

	// The app's SharedPreferences, keyed by the profile id. The app always pushes them with base_version 0,
	// so this entity is last-writer-wins.
	await knex.schema.createTable('user_preferences', (table) => {
		table.uuid('user_id').primary().references('id').inTable('users').onDelete('CASCADE');
		table.text('theme').notNullable().defaultTo('system');
		table.text('language').notNullable().defaultTo('en');
		table.specificType('currency_code', 'char(3)').notNullable().defaultTo('PHP');
		table.boolean('notifications_enabled').notNullable().defaultTo(true);
		table.integer('version').notNullable().defaultTo(0);
		table.timestamp('updated_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.check("theme IN ('system', 'light', 'dark')", [], 'check_user_preferences_theme');
		table.check("language IN ('en', 'fil')", [], 'check_user_preferences_language');
		table.check("currency_code ~ '^[A-Z]{3}$'", [], 'check_user_preferences_currency_code');
		table.check('version >= 0', [], 'check_user_preferences_version');
	});
};

/**
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const down = async (knex) => {
	await knex.schema.dropTable('user_preferences');
	await knex.schema.dropTable('sessions');
	await knex.schema.dropTable('users');
};
