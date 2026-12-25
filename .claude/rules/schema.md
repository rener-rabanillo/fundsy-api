---
paths:
  - 'database/**'
  - 'src/models/**'
  - 'src/services/**'
  - 'src/config/**'
---

# Target PostgreSQL schema

This is the server copy of the Fundsy app's SQLite schema (`../fundsy/lib/core/database/database_schema.dart`, database version 3, read on 2026-12-12). **The app's schema is the source of truth**: when it changes, update this file, write a Knex migration and update the model's column map together. If this file and the app disagree, the app wins; point out the difference to the user.

Requires **PostgreSQL 15+** (`UNIQUE NULLS NOT DISTINCT`, `ON DELETE SET NULL (column)`).

The SQL below is the specification, **implemented** by `database/migrations/20261212090000_create_users.js` … `20261212090600_create_sync.js` (one file per area: users/sessions/preferences, categories + accounts, budgets + goals, transactions, reminders, views, sync), plus `20261212100000_add_otp_and_rate_limits.js` (email verification, two-factor, `otp_codes`, `rate_limits`). They use the Knex builder (`table.uuid`, `table.bigint`, `table.check`, `table.foreign`…) and `knex.raw` for what it can't express (views, the partial and `NULLS NOT DISTINCT` indexes, `SET NULL (column)`). Keep this file and the migrations in step: a schema change is a **new** migration plus an edit here.

## How SQLite maps to PostgreSQL

| App (SQLite)                                              | Server (PostgreSQL)                                                         | Wire (JSON in sync payloads)                      |
| --------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------- |
| `id BLOB` (16-byte UUID)                                  | `uuid`                                                                      | UUID string                                       |
| entity primary key `id`                                   | `PRIMARY KEY (user_id, id)` (default category IDs are shared by every user) | `id`                                              |
| enum `TEXT` + `CHECK (x IN …)`                            | `text` + the same `CHECK (x IN …)` (not native `ENUM` types, see below)     | string                                            |
| boolean `INTEGER` 0/1                                     | `boolean`                                                                   | `0` / `1` (accept `true` / `false` too)           |
| money `INTEGER` minor units                               | `bigint`                                                                    | integer                                           |
| `color INTEGER` (ARGB, up to 4294967295)                  | `bigint` + `CHECK (color BETWEEN 0 AND 4294967295)` (too big for `integer`) | integer                                           |
| rate `REAL` 0–100                                         | `numeric(9,6)`                                                              | number                                            |
| day of month / counts `INTEGER`                           | `smallint` / `integer`                                                      | integer                                           |
| local date `TEXT 'YYYY-MM-DD'`                            | `date`                                                                      | `'YYYY-MM-DD'`                                    |
| local date-time `TEXT 'YYYY-MM-DDTHH:MM:SS'`              | `timestamp(0) without time zone`                                            | `'YYYY-MM-DDTHH:MM:SS'` (with the `T`, no offset) |
| budget month `TEXT 'YYYY-MM'`                             | `text` + `CHECK (month ~ '^[0-9]{4}-(0[1-9]\|1[0-2])$')`                    | `'YYYY-MM'`                                       |
| `time_of_day TEXT 'HH:MM'`                                | `text` + `CHECK (time_of_day ~ '^([01][0-9]\|2[0-3]):[0-5][0-9]$')`         | `'HH:MM'`                                         |
| audit `created_at` / `updated_at` (UTC text with `Z`)     | `timestamptz(3)`                                                            | `'YYYY-MM-DDTHH:MM:SS.sssZ'`                      |
| `GLOB` format checks                                      | dropped: the column type enforces the format                                |                                                   |
| `WITHOUT ROWID`, `STRICT` notes, SQLite 3.18 restrictions | not applicable                                                              |                                                   |
| `version INTEGER NOT NULL DEFAULT 0`                      | `integer NOT NULL DEFAULT 0` + `CHECK (version >= 0)`                       | integer                                           |

- **Why no native `ENUM`**: values can't be removed from a PostgreSQL enum, and the app's enum domains already live in CHECK constraints. A CHECK keeps the two schemas identical and is changed by dropping and re-adding the constraint in a migration.
- **Why composite keys**: `(user_id, id)` primary keys and `(user_id, x_id)` foreign keys keep every user's data separate at the database level. A row can only reference rows of the same user, even if a payload names another user's ID.
- `created_at` / `updated_at` of synced rows are **the app's values** (taken from the payload), so a row reads back exactly as the device wrote it. The server's own change time is `sync_changes.changed_at`.
- Constraint names follow the app: `check_<table>_<column_or_rule>`, plus `uq_<table>_<columns>` for unique indexes and `idx_<table>_<columns>` for the rest. Let Knex/PostgreSQL name primary and foreign keys unless a migration needs to drop them.
- **A CHECK that evaluates to NULL passes**, in PostgreSQL as in SQLite. Rules that compare nullable columns keep the app's explicit `IS NOT NULL` terms.

## Server-only tables

```sql
-- The account owner. Also the app's `profile` entity (sync entity_type 'profile'):
-- profile.id = users.id, profile.name = users.name, profile.email = users.email (read-only through sync).
CREATE TABLE users (
  id uuid PRIMARY KEY,                       -- UUID v7, generated by the server at sign-up
  name text NOT NULL,
  email text NOT NULL,                       -- stored lower-cased and trimmed
  password_hash text NOT NULL,               -- bcrypt
  version integer NOT NULL DEFAULT 0,        -- the profile's version
  sync_seq bigint NOT NULL DEFAULT 0,        -- last change number handed out for this user (see sync.md)
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  updated_at timestamptz(3) NOT NULL DEFAULT now(),
  email_verified_at timestamptz(3),          -- set by the verify_email OTP; NULL users can't sign in (deleted after 7 days)
  two_factor_enabled boolean NOT NULL DEFAULT false,  -- sign-in also needs an emailed OTP
  CONSTRAINT uq_users_email UNIQUE (email),
  CONSTRAINT check_users_name CHECK (length(btrim(name)) > 0),
  CONSTRAINT check_users_version CHECK (version >= 0),
  CONSTRAINT check_users_sync_seq CHECK (sync_seq >= 0)
);

-- The app's SharedPreferences (sync entity_type 'preferences', keyed by the profile id).
-- The app sends base_version 0 every time, so this entity is last-writer-wins.
CREATE TABLE user_preferences (
  user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  theme text NOT NULL DEFAULT 'system',
  language text NOT NULL DEFAULT 'en',
  currency_code char(3) NOT NULL DEFAULT 'PHP',
  notifications_enabled boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 0,
  updated_at timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT check_user_preferences_theme CHECK (theme IN ('system', 'light', 'dark')),
  CONSTRAINT check_user_preferences_language CHECK (language IN ('en', 'fil')),
  CONSTRAINT check_user_preferences_currency_code CHECK (currency_code ~ '^[A-Z]{3}$'),
  CONSTRAINT check_user_preferences_version CHECK (version >= 0)
);
```

```sql
-- One row per signed-in device. The refresh token is an opaque random string; only its SHA-256 digest is stored.
-- Rotated on every refresh (token_hash and expires_at change, the id stays: it is the access token's `sid`).
CREATE TABLE sessions (
  id uuid PRIMARY KEY,                       -- UUID v7
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash bytea NOT NULL,                 -- SHA-256 of the current refresh token
  user_agent text,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  last_used_at timestamptz(3) NOT NULL DEFAULT now(),
  expires_at timestamptz(3) NOT NULL,        -- 30 days after the last refresh
  CONSTRAINT uq_sessions_token_hash UNIQUE (token_hash),
  CONSTRAINT check_sessions_token_hash CHECK (octet_length(token_hash) = 32),
  CONSTRAINT check_sessions_expires_at CHECK (expires_at > created_at)
);
CREATE INDEX idx_sessions_user_id ON sessions (user_id);
```

```sql
-- One row per OTP sent (flows in api.md). Only an HMAC-SHA256 of the code is stored, keyed by JWT_SECRET_KEY
-- over the row id and the code. Deleted by the maintenance job one day after creation.
CREATE TABLE otp_codes (
  id uuid PRIMARY KEY,                       -- UUID v7; also the `jti` of a password-reset verification token
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  purpose text NOT NULL,
  code_hash bytea NOT NULL,
  attempts smallint NOT NULL DEFAULT 0,      -- wrong guesses so far (5 allowed)
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  expires_at timestamptz(3) NOT NULL,        -- 5 minutes after created_at
  challenge_expires_at timestamptz(3),       -- two_factor_authentication only: the sign-in may ask for new codes until then
  consumed_at timestamptz(3),                -- verified successfully
  revoked_at timestamptz(3),                 -- replaced by a newer code, or too many wrong guesses
  token_used_at timestamptz(3),              -- password_reset only: its verification token was used
  CONSTRAINT check_otp_codes_purpose CHECK (purpose IN ('verify_email', 'password_reset', 'two_factor_authentication')),
  CONSTRAINT check_otp_codes_code_hash CHECK (octet_length(code_hash) = 32),
  CONSTRAINT check_otp_codes_attempts CHECK (attempts >= 0),
  CONSTRAINT check_otp_codes_expires_at CHECK (expires_at > created_at),
  CONSTRAINT check_otp_codes_challenge_expires_at CHECK ((purpose = 'two_factor_authentication') = (challenge_expires_at IS NOT NULL)),
  CONSTRAINT check_otp_codes_token_used_at CHECK (token_used_at IS NULL OR (purpose = 'password_reset' AND consumed_at IS NOT NULL))
);
CREATE INDEX idx_otp_codes_user_purpose_created_at ON otp_codes (user_id, purpose, created_at);
CREATE INDEX idx_otp_codes_created_at ON otp_codes (created_at);

-- Fixed-window rate-limit counters. key = SHA-256 of '<limiter>:<subject>' (an IP or an email), so neither is stored.
CREATE TABLE rate_limits (
  key bytea PRIMARY KEY,
  hits integer NOT NULL,
  reset_at timestamptz(3) NOT NULL,
  CONSTRAINT check_rate_limits_key CHECK (octet_length(key) = 32),
  CONSTRAINT check_rate_limits_hits CHECK (hits > 0)
);
CREATE INDEX idx_rate_limits_reset_at ON rate_limits (reset_at);
```

`sync_changes` and `sync_operations` are specified in `sync.md`.

Active sessions are the `sessions` rows above. Access logs (`20261212110000_create_access_logs.js`, 2026-12-12):

```sql
-- Server-only. One row per sign-in, code sent, sign-out or sync (at most hourly per session), for the Security
-- screen. No IP address or location: only the device's User-Agent. Deleted after 90 days and with the user.
CREATE TABLE access_logs (
  id uuid PRIMARY KEY,                       -- UUID v7, so it also sorts by time (the page cursor)
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  session_id uuid,                           -- no FK: the log outlives the session
  action text NOT NULL,
  status text NOT NULL,
  user_agent text,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT check_access_logs_action CHECK (action IN ('log_in', 'otp_request', 'log_out', 'sync')),
  CONSTRAINT check_access_logs_status CHECK (status IN ('success', 'failed'))
);
CREATE INDEX idx_access_logs_user_created_at ON access_logs (user_id, created_at);
CREATE INDEX idx_access_logs_session_action_created_at ON access_logs (session_id, action, created_at);
CREATE INDEX idx_access_logs_created_at ON access_logs (created_at);
```

Risk analyses (`20261212120000_create_risk_analyses.js`, 2026-12-12):

```sql
-- Server-only cache of finished risk analyses (the response the app got), so unchanged data returns the same
-- explanation. Deleted after 30 days and with the user.
CREATE TABLE risk_analyses (
  id uuid PRIMARY KEY,                       -- UUID v7
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  input_hash text NOT NULL,                  -- SHA-256 hex of the engine input + labels + currency
  language text NOT NULL,
  engine_version text NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT uq_risk_analyses_user_input_language UNIQUE (user_id, input_hash, language),
  CONSTRAINT check_risk_analyses_input_hash CHECK (input_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT check_risk_analyses_language CHECK (language IN ('en', 'fil'))
);
CREATE INDEX idx_risk_analyses_user_created_at ON risk_analyses (user_id, created_at);
CREATE INDEX idx_risk_analyses_created_at ON risk_analyses (created_at);
```

AI chat token allowance (`20261212130000_create_ai_token_usage.js`, 2026-12-12, see `api.md` → AI proxy):

```sql
-- Server-only. Tokens (DeepSeek's total_tokens) each user spent per AI feature in the current 24-hour window,
-- which starts with the first metered request. Rows whose window ended are removed by the maintenance job.
CREATE TABLE ai_token_usage (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  feature text NOT NULL,
  window_started_at timestamptz(3) NOT NULL DEFAULT now(),
  tokens_used integer NOT NULL DEFAULT 0,
  updated_at timestamptz(3) NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, feature),
  CONSTRAINT check_ai_token_usage_feature CHECK (feature IN ('chat')),
  CONSTRAINT check_ai_token_usage_tokens_used CHECK (tokens_used >= 0)
);
CREATE INDEX idx_ai_token_usage_window_started_at ON ai_token_usage (window_started_at);
```

## Synced tables

Every synced table starts with `user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE` (deleting a user deletes all their data) and, for entity tables, ends with `version`, `created_at`, `updated_at`. Foreign-key actions (`ON DELETE CASCADE / RESTRICT / SET NULL`) match the app exactly, so a delete has the same effect on the server and on every device that applies it.

### categories

```sql
CREATE TABLE categories (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  id uuid NOT NULL,
  type text NOT NULL,
  name text NOT NULL,
  icon text NOT NULL,
  color bigint NOT NULL,
  is_hidden boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 0,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  updated_at timestamptz(3) NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id),
  UNIQUE (user_id, id, type),                -- target of the discriminator FKs
  CONSTRAINT check_categories_type CHECK (type IN ('income', 'expense')),
  CONSTRAINT check_categories_name CHECK (length(btrim(name)) > 0),
  CONSTRAINT check_categories_color CHECK (color BETWEEN 0 AND 4294967295),
  CONSTRAINT check_categories_version CHECK (version >= 0)
);
```

Default categories have fixed UUID v5 IDs, identical for every user and device. Earned Interest is protected in the app (no delete, no rename or type change); the server doesn't need to enforce that, but must not break it.

### accounts and subtypes

Supertype/subtype with the composite-FK discriminator pattern: the parent has `UNIQUE (user_id, id, type)`, each child references `(user_id, account_id, account_type)` and pins `account_type` with a CHECK. The sync entity `account` is **one payload** containing the `accounts` columns merged with the subtype's columns (see `sync.md`).

```sql
CREATE TABLE accounts (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  id uuid NOT NULL,
  type text NOT NULL,
  name text NOT NULL,
  icon text NOT NULL,
  color bigint NOT NULL,
  is_closed boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 0,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  updated_at timestamptz(3) NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id),
  UNIQUE (user_id, id, type),
  CONSTRAINT check_accounts_type CHECK (type IN ('cash', 'credit', 'asset', 'liability', 'loan')),
  CONSTRAINT check_accounts_name CHECK (length(btrim(name)) > 0),
  CONSTRAINT check_accounts_color CHECK (color BETWEEN 0 AND 4294967295),
  CONSTRAINT check_accounts_version CHECK (version >= 0)
);

-- `cash` (on-budget) and `asset` (off-budget). Interest columns are all-or-nothing:
-- all NULL = physical cash, all set = demand deposit. earned_interest_enabled only means
-- "post interest automatically"; turning it off keeps the details.
CREATE TABLE cash_accounts (
  user_id uuid NOT NULL,
  account_id uuid NOT NULL,
  account_type text NOT NULL,
  earned_interest_enabled boolean NOT NULL DEFAULT false,
  annual_interest_rate numeric(9,6),
  withholding_tax numeric(9,6),
  required_daily_balance bigint,
  day_count_convention text,
  payout_cycle text,
  interest_start_date date,
  interest_category_id uuid,
  interest_category_type text NOT NULL DEFAULT 'income',
  PRIMARY KEY (user_id, account_id),
  FOREIGN KEY (user_id, account_id, account_type) REFERENCES accounts (user_id, id, type) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (user_id, interest_category_id, interest_category_type) REFERENCES categories (user_id, id, type) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT check_cash_accounts_account_type CHECK (account_type IN ('cash', 'asset')),
  CONSTRAINT check_cash_accounts_interest_category_type CHECK (interest_category_type = 'income'),
  CONSTRAINT check_cash_accounts_annual_interest_rate CHECK (annual_interest_rate BETWEEN 0 AND 100),
  CONSTRAINT check_cash_accounts_withholding_tax CHECK (withholding_tax BETWEEN 0 AND 100),
  CONSTRAINT check_cash_accounts_required_daily_balance CHECK (required_daily_balance >= 0),
  CONSTRAINT check_cash_accounts_day_count_convention CHECK (day_count_convention IN ('actual_360', 'actual_365', 'actual_actual')),
  CONSTRAINT check_cash_accounts_payout_cycle CHECK (payout_cycle IN ('daily', 'monthly', 'quarterly', 'semi_annually', 'annually')),
  CONSTRAINT check_cash_accounts_earned_interest_attributes CHECK (
    (earned_interest_enabled = false AND annual_interest_rate IS NULL AND withholding_tax IS NULL AND required_daily_balance IS NULL
      AND day_count_convention IS NULL AND payout_cycle IS NULL AND interest_start_date IS NULL AND interest_category_id IS NULL) OR
    (annual_interest_rate IS NOT NULL AND withholding_tax IS NOT NULL AND required_daily_balance IS NOT NULL
      AND day_count_convention IS NOT NULL AND payout_cycle IS NOT NULL AND interest_start_date IS NOT NULL AND interest_category_id IS NOT NULL)
  )
);

-- The billing due date is derived: statement day + grace period.
CREATE TABLE credit_accounts (
  user_id uuid NOT NULL,
  account_id uuid NOT NULL,
  account_type text NOT NULL DEFAULT 'credit',
  credit_limit bigint NOT NULL,
  statement_day smallint NOT NULL,
  payment_grace_period smallint NOT NULL,
  PRIMARY KEY (user_id, account_id),
  FOREIGN KEY (user_id, account_id, account_type) REFERENCES accounts (user_id, id, type) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT check_credit_accounts_account_type CHECK (account_type = 'credit'),
  CONSTRAINT check_credit_accounts_credit_limit CHECK (credit_limit > 0),
  CONSTRAINT check_credit_accounts_statement_day CHECK (statement_day BETWEEN 1 AND 31),
  CONSTRAINT check_credit_accounts_payment_grace_period CHECK (payment_grace_period BETWEEN 1 AND 31)
);

-- General debts (e.g. owed to family or friends).
CREATE TABLE liability_accounts (
  user_id uuid NOT NULL,
  account_id uuid NOT NULL,
  account_type text NOT NULL DEFAULT 'liability',
  due_date date,
  PRIMARY KEY (user_id, account_id),
  FOREIGN KEY (user_id, account_id, account_type) REFERENCES accounts (user_id, id, type) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT check_liability_accounts_account_type CHECK (account_type = 'liability')
);

-- Amortized debts. principal_amount is the original amount borrowed; the outstanding balance comes from transactions.
CREATE TABLE loan_accounts (
  user_id uuid NOT NULL,
  account_id uuid NOT NULL,
  account_type text NOT NULL DEFAULT 'loan',
  principal_amount bigint NOT NULL,
  initial_date date NOT NULL,
  annual_contractual_rate numeric(9,6) NOT NULL,
  loan_term_in_months integer NOT NULL,
  payment_cycle text NOT NULL,
  first_day_of_semi_monthly smallint,
  second_day_of_semi_monthly smallint,
  PRIMARY KEY (user_id, account_id),
  FOREIGN KEY (user_id, account_id, account_type) REFERENCES accounts (user_id, id, type) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT check_loan_accounts_account_type CHECK (account_type = 'loan'),
  CONSTRAINT check_loan_accounts_principal_amount CHECK (principal_amount > 0),
  CONSTRAINT check_loan_accounts_annual_contractual_rate CHECK (annual_contractual_rate BETWEEN 0 AND 100),
  CONSTRAINT check_loan_accounts_loan_term_in_months CHECK (loan_term_in_months > 0),
  CONSTRAINT check_loan_accounts_payment_cycle CHECK (payment_cycle IN ('weekly', 'bi_weekly', 'semi_monthly', 'monthly')),
  CONSTRAINT check_loan_accounts_semi_monthly_days CHECK (
    (payment_cycle = 'semi_monthly' AND first_day_of_semi_monthly IS NOT NULL AND second_day_of_semi_monthly IS NOT NULL
      AND first_day_of_semi_monthly BETWEEN 1 AND 31 AND second_day_of_semi_monthly BETWEEN 1 AND 31
      AND first_day_of_semi_monthly < second_day_of_semi_monthly) OR
    (payment_cycle <> 'semi_monthly' AND first_day_of_semi_monthly IS NULL AND second_day_of_semi_monthly IS NULL)
  )
);
```

`ON UPDATE CASCADE` on the discriminator lets `accounts.type` change between `cash` and `asset` (same subtype table). A change to a type with another subtype table (e.g. `cash` → `credit`) means: delete the old subtype row, update `accounts.type`, insert the new subtype row, in one transaction.

### monthly_budget_allocations

```sql
CREATE TABLE monthly_budget_allocations (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  id uuid NOT NULL,
  category_id uuid NOT NULL,
  category_type text NOT NULL DEFAULT 'expense',
  month text NOT NULL,
  amount_funded bigint NOT NULL DEFAULT 0,
  version integer NOT NULL DEFAULT 0,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  updated_at timestamptz(3) NOT NULL DEFAULT now(),
  ends_budget boolean NOT NULL DEFAULT false,
  amount_released bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id),
  CONSTRAINT uq_monthly_budget_allocations_category_month UNIQUE (user_id, category_id, month),
  FOREIGN KEY (user_id, category_id, category_type) REFERENCES categories (user_id, id, type) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT check_monthly_budget_allocations_category_type CHECK (category_type = 'expense'),
  CONSTRAINT check_monthly_budget_allocations_month CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  CONSTRAINT check_monthly_budget_allocations_amount_funded CHECK (amount_funded >= 0),
  CONSTRAINT check_monthly_budget_allocations_version CHECK (version >= 0),
  CONSTRAINT check_monthly_budget_allocations_amount_released CHECK (amount_released >= 0)
);
```

Only `amount_funded` is stored; spending, carry-over and remaining are derived. **Removing a budget from a month on** (app schema version 6, migration `20261218090000_add_budget_removal_columns`, user 2026-12-18): the app deletes the rows from that month on and, when the budget had earlier months, writes an end row in that month (`ends_budget` true, `amount_funded` 0, `amount_released` = the unspent carry-over given back to the money bag). A category has a budget in a month while its latest row up to that month doesn't end it. The carry-over into a month counts from the month the budget was added (its first row, or the first one after its latest removal; user 2026-12-25), so earlier spending isn't charged to it: funding before the month − `amount_released` up to the month − spending before the month (`financialSnapshot.findBudgets`).

### goals

```sql
-- `variable` goals have only a target; `fixed` goals also have a contribution schedule.
CREATE TABLE goals (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  id uuid NOT NULL,
  type text NOT NULL,
  name text NOT NULL,
  icon text NOT NULL,
  color bigint NOT NULL,
  amount_funded bigint NOT NULL DEFAULT 0,
  target_amount bigint NOT NULL,
  initial_date date,
  contribution_period text,
  first_day_of_semi_monthly smallint,
  second_day_of_semi_monthly smallint,
  goal_term_in_months integer,
  achieved_at date,
  version integer NOT NULL DEFAULT 0,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  updated_at timestamptz(3) NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id),
  CONSTRAINT check_goals_type CHECK (type IN ('variable', 'fixed')),
  CONSTRAINT check_goals_name CHECK (length(btrim(name)) > 0),
  CONSTRAINT check_goals_color CHECK (color BETWEEN 0 AND 4294967295),
  CONSTRAINT check_goals_amount_funded CHECK (amount_funded >= 0),
  CONSTRAINT check_goals_target_amount CHECK (target_amount > 0),
  CONSTRAINT check_goals_contribution_period CHECK (contribution_period IN ('weekly', 'bi_weekly', 'semi_monthly', 'monthly')),
  CONSTRAINT check_goals_goal_term_in_months CHECK (goal_term_in_months > 0),
  CONSTRAINT check_goals_version CHECK (version >= 0),
  CONSTRAINT check_goals_fixed_attributes CHECK (
    (type = 'fixed' AND initial_date IS NOT NULL AND contribution_period IS NOT NULL AND goal_term_in_months IS NOT NULL) OR
    (type = 'variable' AND initial_date IS NULL AND contribution_period IS NULL AND goal_term_in_months IS NULL)
  ),
  CONSTRAINT check_goals_semi_monthly_days CHECK (
    (contribution_period = 'semi_monthly' AND first_day_of_semi_monthly IS NOT NULL AND second_day_of_semi_monthly IS NOT NULL
      AND first_day_of_semi_monthly BETWEEN 1 AND 31 AND second_day_of_semi_monthly BETWEEN 1 AND 31
      AND first_day_of_semi_monthly < second_day_of_semi_monthly) OR
    ((contribution_period IS NULL OR contribution_period <> 'semi_monthly') AND first_day_of_semi_monthly IS NULL AND second_day_of_semi_monthly IS NULL)
  )
);
```

### scheduled_transactions

```sql
-- Rules that create transactions. NULL posting_cycle = one-time (a future-dated transaction).
-- start_at / next_occurrence_at are local date-times; next_occurrence_at NULL + is_active false = finished.
CREATE TABLE scheduled_transactions (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  id uuid NOT NULL,
  type text NOT NULL,
  source_account_id uuid,
  destination_account_id uuid,
  category_id uuid,
  description text NOT NULL,
  amount bigint NOT NULL,
  note text,
  posting_cycle text,
  first_day_of_semi_monthly smallint,
  second_day_of_semi_monthly smallint,
  start_at timestamp(0) without time zone NOT NULL,
  end_date date,
  next_occurrence_at timestamp(0) without time zone,
  is_active boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 0,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  updated_at timestamptz(3) NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id, source_account_id) REFERENCES accounts (user_id, id) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (user_id, destination_account_id) REFERENCES accounts (user_id, id) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (user_id, category_id) REFERENCES categories (user_id, id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT check_scheduled_transactions_type CHECK (type IN ('inflow', 'outflow', 'transfer')),
  CONSTRAINT check_scheduled_transactions_type_validation CHECK (
    (type = 'inflow' AND source_account_id IS NULL AND destination_account_id IS NOT NULL AND category_id IS NOT NULL) OR
    (type = 'outflow' AND source_account_id IS NOT NULL AND destination_account_id IS NULL AND category_id IS NOT NULL) OR
    (type = 'transfer' AND source_account_id IS NOT NULL AND destination_account_id IS NOT NULL AND source_account_id <> destination_account_id)
  ),
  CONSTRAINT check_scheduled_transactions_amount CHECK (amount > 0),
  CONSTRAINT check_scheduled_transactions_posting_cycle CHECK (posting_cycle IN ('daily', 'weekly', 'bi_weekly', 'semi_monthly', 'monthly', 'quarterly', 'semi_annually', 'annually')),
  CONSTRAINT check_scheduled_transactions_semi_monthly_days CHECK (
    (posting_cycle = 'semi_monthly' AND first_day_of_semi_monthly IS NOT NULL AND second_day_of_semi_monthly IS NOT NULL
      AND first_day_of_semi_monthly BETWEEN 1 AND 31 AND second_day_of_semi_monthly BETWEEN 1 AND 31
      AND first_day_of_semi_monthly < second_day_of_semi_monthly) OR
    ((posting_cycle IS NULL OR posting_cycle <> 'semi_monthly') AND first_day_of_semi_monthly IS NULL AND second_day_of_semi_monthly IS NULL)
  ),
  CONSTRAINT check_scheduled_transactions_end_date CHECK (end_date IS NULL OR (posting_cycle IS NOT NULL AND end_date >= start_at::date)),
  CONSTRAINT check_scheduled_transactions_version CHECK (version >= 0)
);

CREATE INDEX idx_scheduled_transactions_next_occurrence ON scheduled_transactions (user_id, is_active, next_occurrence_at);
```

### transactions

```sql
-- Exactly one of debit (money out) / credit (money in).
-- kind: standard (category required) | opening_balance (uncategorized, at most one per account) | transfer (a leg of `transfers`).
-- Automated rows: automation_type + automation_fingerprint (SHA-256 hex), id = UUID v5 of the fingerprint.
-- Imported statement rows: import_fingerprint (SHA-256 hex), id = UUID v5 of it.
CREATE TABLE transactions (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  id uuid NOT NULL,
  account_id uuid NOT NULL,
  category_id uuid,
  kind text NOT NULL DEFAULT 'standard',
  occurred_at timestamp(0) without time zone NOT NULL,
  description text NOT NULL,
  debit bigint,
  credit bigint,
  note text,
  automation_type text,
  automation_fingerprint text,
  scheduled_transaction_id uuid,
  version integer NOT NULL DEFAULT 0,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  updated_at timestamptz(3) NOT NULL DEFAULT now(),
  import_fingerprint text,
  PRIMARY KEY (user_id, id),
  CONSTRAINT uq_transactions_automation_fingerprint UNIQUE (user_id, automation_fingerprint),
  CONSTRAINT uq_transactions_import_fingerprint UNIQUE (user_id, import_fingerprint),
  FOREIGN KEY (user_id, account_id) REFERENCES accounts (user_id, id) ON UPDATE CASCADE ON DELETE RESTRICT,
  FOREIGN KEY (user_id, category_id) REFERENCES categories (user_id, id) ON UPDATE CASCADE ON DELETE RESTRICT,
  -- Only the id column is nulled: plain SET NULL would also null user_id.
  FOREIGN KEY (user_id, scheduled_transaction_id) REFERENCES scheduled_transactions (user_id, id) ON UPDATE CASCADE ON DELETE SET NULL (scheduled_transaction_id),
  CONSTRAINT check_transactions_kind CHECK (kind IN ('standard', 'opening_balance', 'transfer')),
  CONSTRAINT check_transactions_amount CHECK (
    (debit IS NOT NULL AND debit > 0 AND credit IS NULL) OR
    (credit IS NOT NULL AND credit > 0 AND debit IS NULL)
  ),
  CONSTRAINT check_transactions_category CHECK (
    (kind = 'standard' AND category_id IS NOT NULL) OR
    (kind = 'opening_balance' AND category_id IS NULL) OR
    (kind = 'transfer')
  ),
  CONSTRAINT check_transactions_automation_type CHECK (automation_type IN ('earned_interest', 'scheduled_transaction')),
  CONSTRAINT check_transactions_automation CHECK (
    (automation_type IS NULL AND automation_fingerprint IS NULL AND scheduled_transaction_id IS NULL) OR
    (automation_type = 'earned_interest' AND automation_fingerprint IS NOT NULL AND scheduled_transaction_id IS NULL AND kind = 'standard') OR
    (automation_type = 'scheduled_transaction' AND automation_fingerprint IS NOT NULL AND kind <> 'opening_balance')
  ),
  CONSTRAINT check_transactions_import_fingerprint CHECK (import_fingerprint IS NULL OR (kind = 'standard' AND automation_type IS NULL)),
  CONSTRAINT check_transactions_version CHECK (version >= 0)
);

CREATE INDEX idx_transactions_account_occurred_at ON transactions (user_id, account_id, occurred_at);
CREATE INDEX idx_transactions_category_occurred_at ON transactions (user_id, category_id, occurred_at);
CREATE UNIQUE INDEX uq_transactions_opening_balance ON transactions (user_id, account_id) WHERE kind = 'opening_balance';
CREATE INDEX idx_transactions_scheduled_transaction_id ON transactions (user_id, scheduled_transaction_id);
```

PostgreSQL `UNIQUE` treats NULLs as distinct, so the two fingerprint constraints only bind non-NULL values (the app's partial unique index on `import_fingerprint` is equivalent).

### transfers

```sql
-- Links the two legs: source = debit leg, destination = credit leg. Deleting either leg deletes the transfer.
CREATE TABLE transfers (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  id uuid NOT NULL,
  source_transaction_id uuid NOT NULL,
  destination_transaction_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 0,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  updated_at timestamptz(3) NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id),
  CONSTRAINT uq_transfers_source_transaction_id UNIQUE (user_id, source_transaction_id),
  CONSTRAINT uq_transfers_destination_transaction_id UNIQUE (user_id, destination_transaction_id),
  FOREIGN KEY (user_id, source_transaction_id) REFERENCES transactions (user_id, id) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (user_id, destination_transaction_id) REFERENCES transactions (user_id, id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT check_transfers_distinct_legs CHECK (source_transaction_id <> destination_transaction_id),
  CONSTRAINT check_transfers_version CHECK (version >= 0)
);
```

### reminders

```sql
-- One row per reminder the user set. entity_id is polymorphic (account, goal or scheduled transaction,
-- depending on reminder_type), so it has no FK.
CREATE TABLE reminders (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  id uuid NOT NULL,
  reminder_type text NOT NULL,
  entity_id uuid,
  is_enabled boolean NOT NULL DEFAULT true,
  offset_days smallint NOT NULL DEFAULT 0,
  time_of_day text NOT NULL DEFAULT '09:00',
  version integer NOT NULL DEFAULT 0,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  updated_at timestamptz(3) NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id),
  CONSTRAINT check_reminders_reminder_type CHECK (reminder_type IN ('daily_log', 'credit_due', 'liability_due', 'loan_due', 'goal_funding', 'scheduled_transaction')),
  CONSTRAINT check_reminders_entity_id CHECK (
    (reminder_type = 'daily_log' AND entity_id IS NULL AND offset_days = 0) OR
    (reminder_type <> 'daily_log' AND entity_id IS NOT NULL)
  ),
  CONSTRAINT check_reminders_offset_days CHECK (offset_days BETWEEN 0 AND 14),
  CONSTRAINT check_reminders_time_of_day CHECK (time_of_day ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  CONSTRAINT check_reminders_version CHECK (version >= 0)
);

CREATE UNIQUE INDEX uq_reminders_type_entity ON reminders (user_id, reminder_type, entity_id) NULLS NOT DISTINCT;
```

The app's cleanup triggers (`trg_*_delete_reminders`) are **not** mirrored: the app sends an explicit reminder `delete` before deleting the referenced record, and a server trigger would delete rows without recording tombstones in `sync_changes`.

## Views (derived values)

Same logic as the app's views, grouped by `user_id` and always queried with `WHERE user_id = ?`. `SUM(bigint)` returns `numeric` in PostgreSQL (a string in `pg`), so cast sums back to `bigint`.

```sql
CREATE VIEW all_accounts AS
SELECT
  a.user_id, a.id, a.type, a.name, a.icon, a.color, a.is_closed, a.version, a.created_at, a.updated_at,
  a.type = 'cash' AS is_on_budget,  -- credit left the budget on 2026-12-14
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
LEFT JOIN loan_accounts lo ON lo.user_id = a.user_id AND lo.account_id = a.id;

-- Net spending per expense category per month on on-budget accounts; refunds (credits) reduce it.
CREATE VIEW category_monthly_spending AS
SELECT
  t.user_id,
  t.category_id,
  to_char(t.occurred_at, 'YYYY-MM') AS month,
  (COALESCE(SUM(t.debit), 0) - COALESCE(SUM(t.credit), 0))::bigint AS amount_spent
FROM transactions t
JOIN accounts a ON a.user_id = t.user_id AND a.id = t.account_id
JOIN categories c ON c.user_id = t.user_id AND c.id = t.category_id
WHERE a.type = 'cash' AND c.type = 'expense'
GROUP BY t.user_id, t.category_id, to_char(t.occurred_at, 'YYYY-MM');

-- Money available to assign: income-categorized or opening-balance credits into on-budget cash accounts,
-- minus all budget funding, minus all goal funding.
CREATE VIEW money_bag AS
SELECT
  u.id AS user_id,
  (
    (SELECT COALESCE(SUM(t.credit), 0)
     FROM transactions t
     JOIN accounts a ON a.user_id = t.user_id AND a.id = t.account_id
     LEFT JOIN categories c ON c.user_id = t.user_id AND c.id = t.category_id
     WHERE t.user_id = u.id AND a.type = 'cash' AND t.credit IS NOT NULL
       AND (c.type = 'income' OR t.kind = 'opening_balance'))
    - (SELECT COALESCE(SUM(m.amount_funded - m.amount_released), 0) FROM monthly_budget_allocations m WHERE m.user_id = u.id)
    - (SELECT COALESCE(SUM(amount_funded), 0) FROM goals g WHERE g.user_id = u.id)
  )::bigint AS amount
FROM users u;
```

## Not mirrored

- `scheduled_notifications`, `notifications`: device-local (OS notification IDs and the in-app inbox).
- `sync_outbox`: the app's push queue. Its server-side counterparts are `sync_operations` and `sync_changes` (`sync.md`).
- The app's `profile` table: it is `users` here.
