/**
 * Email verification, two-factor authentication, one-time passwords and rate limiting (server-only tables).
 *
 * - users.email_verified_at: set when the sign-up OTP is verified. Unverified users can't sign in.
 * - users.two_factor_enabled: when true, sign-in also needs an OTP sent to the user's email.
 * - otp_codes: one row per code sent. Only an HMAC of the code is stored.
 * - rate_limits: fixed-window counters keyed by a SHA-256 of "<limiter>:<subject>" (IP or email), so no raw
 *   email or IP address is stored.
 *
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const up = async (knex) => {
	await knex.schema.alterTable('users', (table) => {
		table.timestamp('email_verified_at', { useTz: true, precision: 3 });
		table.boolean('two_factor_enabled').notNullable().defaultTo(false);
	});

	await knex.schema.createTable('otp_codes', (table) => {
		table.uuid('id').primary(); // UUID v7; also the `jti` of a password-reset verification token
		table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
		table.text('purpose').notNullable();
		table.binary('code_hash').notNullable(); // HMAC-SHA256 of the code
		table.smallint('attempts').notNullable().defaultTo(0); // wrong guesses so far
		table.timestamp('created_at', { useTz: true, precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
		table.timestamp('expires_at', { useTz: true, precision: 3 }).notNullable();
		// two_factor_authentication only: until when this sign-in may ask for another code (it started with a correct password).
		table.timestamp('challenge_expires_at', { useTz: true, precision: 3 });
		table.timestamp('consumed_at', { useTz: true, precision: 3 }); // verified successfully
		table.timestamp('revoked_at', { useTz: true, precision: 3 }); // replaced by a newer code, or too many wrong guesses
		table.timestamp('token_used_at', { useTz: true, precision: 3 }); // password_reset only: its verification token was used
		table.index(['user_id', 'purpose', 'created_at'], 'idx_otp_codes_user_purpose_created_at');
		table.index(['created_at'], 'idx_otp_codes_created_at'); // cleanup
		table.check("purpose IN ('verify_email', 'password_reset', 'two_factor_authentication')", [], 'check_otp_codes_purpose');
		table.check('octet_length(code_hash) = 32', [], 'check_otp_codes_code_hash');
		table.check('attempts >= 0', [], 'check_otp_codes_attempts');
		table.check('expires_at > created_at', [], 'check_otp_codes_expires_at');
		table.check("(purpose = 'two_factor_authentication') = (challenge_expires_at IS NOT NULL)", [], 'check_otp_codes_challenge_expires_at');
		table.check("token_used_at IS NULL OR (purpose = 'password_reset' AND consumed_at IS NOT NULL)", [], 'check_otp_codes_token_used_at');
	});

	await knex.schema.createTable('rate_limits', (table) => {
		table.binary('key').primary(); // SHA-256 of "<limiter>:<subject>"
		table.integer('hits').notNullable();
		table.timestamp('reset_at', { useTz: true, precision: 3 }).notNullable();
		table.index(['reset_at'], 'idx_rate_limits_reset_at'); // cleanup
		table.check('octet_length(key) = 32', [], 'check_rate_limits_key');
		table.check('hits > 0', [], 'check_rate_limits_hits');
	});
};

/**
 * @param { import('knex').Knex } knex
 * @returns { Promise<void> }
 */
export const down = async (knex) => {
	await knex.schema.dropTable('rate_limits');
	await knex.schema.dropTable('otp_codes');
	await knex.schema.alterTable('users', (table) => {
		table.dropColumn('two_factor_enabled');
		table.dropColumn('email_verified_at');
	});
};
