---
paths:
  - 'database/**'
  - 'src/config/**'
  - 'src/models/**'
  - 'src/services/**'
---

# Database, Knex and data-access rules

The target schema is in `schema.md`; the sync tables and write path are in `sync.md`.

## Connection (`src/config/database.js`)

- One shared Knex instance for the whole process, built from `database/knexfile.js` with `process.env.NODE_ENV || 'development'`. Import it as `import knex from '../config/database.js';`. Never create a second instance or a raw `pg.Pool`.
- Register the `pg` type parsers **before** creating the instance, so local values never pass through JS `Date` (which would shift them by the server's time zone):
  - `1082` `date` → keep the string (`'YYYY-MM-DD'`).
  - `1114` `timestamp without time zone` → keep the string and turn the space into `T` (`'2026-12-12 08:30:00'` → `'2026-12-12T08:30:00'`).
  - `1184` `timestamptz` → convert to ISO-8601 UTC with milliseconds and `Z` (what the app writes), e.g. `new Date(value).toISOString()`.
  - `20` `bigint` → `Number` (money and `seq` stay far below 2^53).
  - Leave `1700` `numeric` as a string at the driver level and convert rates to `Number` in the model's mapper.
- Set the session time zone to UTC (pool `afterCreate`: `SET TIME ZONE 'UTC'`) so `now()` and `timestamptz` output are UTC.
- The knexfile has one `base` config shared by every environment (`development`, `test`, `staging`, `production`): connection from `DATABASE_URL`, pool 0–10 with the UTC `afterCreate`, and an absolute migrations directory. `KNEX_DEBUG=true` turns on `debug` in development only; it prints every query **with its bindings**, i.e. users' financial data, so never use it against real data.
- The type parsers above are registered in `src/config/database.js`, so they apply to the app, not to the Knex CLI. Migrations don't depend on them.

## Migrations (`database/migrations/`)

- **The schema changes only through Knex migrations.** No hand-run SQL, no `.sql` dump files (the old MySQL `database/DDL` and `DML` folders are being deleted).
- Create files with `migrate:make` (see CLAUDE.md → Commands) so the timestamp prefix is right. ES module syntax: `export const up = async (knex) => { … }; export const down = async (knex) => { … };` with the JSDoc `@param { import('knex').Knex } knex` header the existing file uses.
- **Every `up` has a working `down`** that reverses it completely (drop views before tables, children before parents). Run up → down → up against a disposable database before reporting a migration as done; if no database is available, say so.
- Migrations run in a transaction by default; keep it that way. Don't `CREATE INDEX CONCURRENTLY` unless the user asks (it needs `config.transaction = false`).
- **Never edit a migration that has run against a shared database**; add a new one. Ask the user before editing an existing migration. Don't put helper files in `database/migrations/`: Knex treats every file there as a migration, so each migration is self-contained.
- No `hasTable` guards around `createTable`: the migrations table already records what ran, and guards hide drift. Use `createTable`, not `createTableIfNotExists`.
- Use the builder where it fits (`table.uuid('id').notNullable()`, `table.bigint`, `table.boolean`, `table.timestamp('occurred_at', { useTz: false, precision: 0 })`, `table.timestamp('created_at', { useTz: true, precision: 3 })`, `table.date`, `table.text`, `table.primary(['user_id', 'id'])`, `table.unique([...], { indexName })`, `table.check(sql, [], name)`, `table.foreign([...]).references([...]).inTable(...).onDelete(...)`). Use `knex.raw` for views, partial and `NULLS NOT DISTINCT` indexes, `ON DELETE SET NULL (column)`, and multi-line CHECKs where the raw SQL is clearer. Keep `schema.md`'s constraint names.
- Don't use `table.enu(..., { useNative: true })` or `CREATE TYPE … AS ENUM`; enum domains are `text` + CHECK (`schema.md` explains why).
- Seed data: none on the server. Default categories are created by the app and arrive through sync. Ask before adding Knex seeds (dev fixtures only, never in production).

## Models (`src/models/<x>.model.js`)

- A model is the **only** place that knows table and column names. It exports plain async functions (no classes).
- Every function takes `userId` first and an optional executor last (`db = knex`). Services pass `trx` when the call is part of a transaction. Use `knex.fn.now()` (the base instance) for SQL `now()`, not `db.fn`, which a transaction may not have.
- Synced entities speak the **wire format** in both directions. Their **column map** (`{ column: codec }`, codecs from `src/models/codecs.js`) is the whitelist of keys and the conversion of each: `uuid`, `text`, `integer` (also money, colors, bigint), `boolean` (0/1 on the wire, `true`/`false` accepted), `rate` (numeric ↔ JSON number), `date`, `localDateTime`, `utc`. Keys outside the map (including `user_id`) are ignored; a wrong JSON type is a 422 `INVALID_PAYLOAD`. Never write `req.body` or a payload straight into `insert`/`update`.
- Single-table entities: `defineTable({ table, columns })` in `table.model.js` gives `toRecord`, `findAll`, `findById`, `findByIds`, `findWhere` (column conditions), `insert`, `update` (returns null if missing), `remove` (returns the count), all scoped to the user and returning wire records. Export the ones you use by name at the bottom of `<x>.model.js`.
- Multi-table entities keep the same interface by hand: `account.model.js` reads with one LEFT JOIN of the four subtype tables, writes `accounts` + the subtype row, and replaces the subtype row when `type` moves to another subtype table.
- `users` / `sessions` / `otp_codes` / `rate_limits` / `sync_*` models are not wire-format entities: `user.model.js` exposes the profile columns (never `password_hash` except through `findAuth*` / `findCredentials*`, which only auth and password checks use), `session.model.js` works on token digests, `otp.model.js` on code HMACs (live codes are locked `FOR UPDATE` while a guess is checked), `rateLimit.model.js` counts hits with one atomic `INSERT … ON CONFLICT DO UPDATE`.
- Cleanup of server-only tables (expired sessions and rate-limit rows, old OTPs, stale unverified users) lives in `maintenance.service.js`, which `app.js` runs hourly. Each model exposes its own `remove…` function for it.
- Select explicit columns, not `select('*')`, for anything returned to a client (never return `password_hash`).
- Read derived values from the views (`all_accounts`, `category_monthly_spending`, `money_bag`), always with `where('user_id', userId)`.
- Load collections with `whereIn` in one query, never a query per row.
- Writes to synced tables go through the sync write path (`sync.md` → Rules for server code). A model's raw `insert`/`update`/`del` on a synced table is called only from there.

## Services and transactions

- A service owns the transaction: `await knex.transaction(async (trx) => { … })`, passing `trx` to every model call inside. Never mix `knex` and `trx` inside one unit of work.
- Business invariants that depend on stored state (version checks, "is this ID already used", balances) are checked **inside** the transaction that writes, with the user row locked (`FOR UPDATE`, `sync.md`).
- Translate PostgreSQL errors into domain errors in the service, by SQLSTATE (`error.code`) and `error.constraint`: `23505` unique violation (duplicate, or an already-applied deterministic ID), `23503` foreign key (missing parent, or a delete blocked by `RESTRICT`), `23514` CHECK, `23502` NOT NULL, `40001` / `40P01` serialization failure or deadlock (retry the transaction once). Never send the raw driver message to the client.
- Use `RETURNING` (`.returning([...])`) instead of a second `SELECT` after an insert or update.
