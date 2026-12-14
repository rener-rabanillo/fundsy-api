# Fundsy API

The back end of **Fundsy**, a personal finance mobile app (Flutter, Android) with AI features that predict problems, suggest fixes and manage financial risk. The app lives in a sibling repo, `../fundsy` (read its `CLAUDE.md` for the product and domain rules). This server has three jobs:

1. **Accounts and auth**: registration with email verification, log in (with optional email two-factor), password reset, all through emailed one-time passwords (OTPs); JWT access tokens and opaque refresh tokens (one session per device), profile, password, account deletion; rate limiting on every `/auth` route.
2. **Sync**: the app is **offline-first**. SQLite on the phone is the source of truth for the user. Each write is saved locally and queued in the app's `sync_outbox`, and pushed here in the background. This server keeps one copy per user in PostgreSQL and hands each device the changes made by the user's other devices. See [Sync](#sync-summary) and `.claude/rules/sync.md`.
3. **AI proxy**: forecasting, risk detection, insights chat and receipt reading call an LLM (**DeepSeek**) through this server. Receipt reading, the assistant chat and the risk analysis are built; forecasting is future. The risk analysis runs a **Monte Carlo simulation in Python** (`engine/`), spawned by the server, and DeepSeek only explains its results. The app never talks to an LLM provider and never holds provider keys. Provider keys live only in this server's environment.

## Domain rules (from the app, settled there)

- **Debit = money out, credit = money in**, from the user's point of view. For every account type, **balance = Σcredit − Σdebit**. It is derived and never stored. Credit, liability and loan balances are negative while money is owed.
- Accounts: only `cash` is **on-budget**; `asset` (a cash or bank account the user left out of the budget), `credit`, `liability` and `loan` are **off-budget** (net worth only). Credit cards left the budget on 2026-12-14 (user; migration `20261214090000_make_credit_accounts_off_budget`), so card purchases don't count as budget spending and paying a card from a cash account is an expense-categorized transfer. Accounts are _closed_ (`is_closed`), categories are _hidden_ (`is_hidden`), not deleted.
- Money is **integer minor units** with **no currency column**. The currency is one app-wide user preference (`user_preferences.currency_code`). Changing it relabels amounts and doesn't convert them.
- **Derived values are never stored**: account balances, budget spending and the money bag come from the views `all_accounts`, `category_monthly_spending` and `money_bag`.
- Deletes are **hard deletes** (no `deleted_at` / `archived_at`). A delete reaches the server as a sync `delete` operation and is recorded as a tombstone in `sync_changes`.
- IDs are made **by the client**: UUID v7 for new rows, UUID v5 for rows every device must create identically (default categories, automated transactions from `automation_fingerprint`, imported statement rows from `import_fingerprint`). The server never re-keys a synced row. Default category IDs are the **same for every user**, which is why every synced table's primary key is `(user_id, id)`.
- Every synced row carries a `version` integer used for **optimistic concurrency**. A write states the version it was based on (`base_version`); the server applies it only if its stored version still matches, otherwise the outcome is `conflict`.

## Tech stack

- **Node.js 24**, ES modules (`"type": "module"`): always `import`/`export`, with the `.js` extension on relative imports.
- **Express 5** (`express@^5`). Rejected promises from async handlers reach the error middleware automatically.
- **PostgreSQL** (18 locally; 15 or later required: the schema uses `NULLS NOT DISTINCT` and `ON DELETE SET NULL (column)`) through **Knex 3** + `pg`. Knex is used both for **migrations** and for **every query**: build queries with the Knex builder or `knex.raw` with `?` / `:name` bindings. Never interpolate values into SQL.
- Auth: `jsonwebtoken` for access tokens (HS256, 15 min, signed with `JWT_SECRET_KEY`), **opaque refresh tokens** stored hashed in `sessions` (30 days from the last refresh, rotated on every refresh), `bcrypt` (cost 10) for passwords. 6-digit email OTPs stored as an HMAC in `otp_codes`. No cookies: the app sends tokens in headers and bodies.
- Email: `nodemailer` over SMTP (`SMTP_URL`). Without `SMTP_URL` (development only) emails are printed to the console instead, which is how OTPs are read while testing.
- Rate limiting: our own fixed-window limiter backed by the PostgreSQL `rate_limits` table (`src/middlewares/rateLimit.middleware.js`), so limits hold across restarts and instances. No rate-limit package.
- IDs: `uuid` (`v7` through `src/utils/crypto.handler.js`).
- Tooling: ESLint 10 flat config (`eslint.config.js`: JS, JSON and Markdown), Prettier 3 (`.prettierrc`), nodemon.
- **Risk engine**: Python 3 (3.14 locally) with **NumPy pinned** in `engine/requirements.txt` (`pip install -r engine/requirements.txt`; approved by the user 2026-12-12). Deployments need Python next to Node. Its tests: `python -m unittest discover -s engine` (built-in `unittest`).
- **No test framework is installed yet.** Ask before adding one (the suggestion would be `node:test`, built in, plus `supertest` against a throwaway PostgreSQL database).

MySQL is gone (2026-12-12): no `mysql2`, no stored procedures, no `.sql` dumps. Don't reintroduce any of it.

## Commands

```sh
npm install
npm run dev               # nodemon, loads .env through node --env-file
npm start
npm run lint              # eslint .  (must be clean before a change counts as done)
npx prettier --write <files you changed>   # NOT `npm run prettier` (rewrites the whole repo)
npx prettier --check <files you changed>

# Migrations (Knex CLI with .env loaded)
npm run db:migrate        # migrate:latest
npm run db:rollback       # migrate:rollback (last batch)
npm run db:status
npm run db:make -- <name> # new file in database/migrations/
```

`NODE_ENV` picks the knexfile environment (`development` by default; also `test`, `staging`, `production`). The scripts read `.env`, so they always target the database in `.env`: to test against a throwaway database, run the CLI directly with `DATABASE_URL` set instead (`node node_modules/knex/bin/cli.js --knexfile database/knexfile.js migrate:latest`).

Environment variables (`.env`, never committed; checked at startup by `src/config/env.js`; documented in `.env.example`): `HOST` (default `0.0.0.0`), `PORT` (default 3000), `TRUST_PROXY` (Express `trust proxy`, needed behind a reverse proxy or every client shares one IP for rate limiting), `DATABASE_URL` (required), `JWT_SECRET_KEY` (required: signs access and password-reset tokens and keys the OTP HMAC; refresh tokens need no key), `SMTP_URL` and `MAIL_FROM` (required in production), `DEEPSEEK_API_KEY` (optional: without it the AI endpoints answer 503 `AI_UNAVAILABLE`), `DEEPSEEK_BASE_URL` (default `https://api.deepseek.com`), `DEEPSEEK_MODEL` (default `deepseek-flash`), `DEEPSEEK_TIMEOUT_MS` (default 30000), `PYTHON_BIN` (default `python3`), `RISK_ENGINE_TIMEOUT_MS` (default 20000), `RISK_ENGINE_MAX_CONCURRENT` (default 2). `KNEX_DEBUG=true` logs every query with its bindings in development: never against real data.

## Architecture

A layered Express app. Requests flow **router → controller → service → model → Knex**, and each layer only calls the one below it.

```text
app.js                              # entry: middleware, /api/v1 routers, 404 fallback, error middleware, listen, maintenance job
engine/                             # Python: risk_simulation.py (Monte Carlo, stdin/stdout JSON), its tests, requirements.txt, fixtures/
database/
  knexfile.js                       # one base config (UTC sessions, migrations dir) for every NODE_ENV
  migrations/                       # Knex migrations: the only way the schema changes
src/
  config/database.js                # the shared Knex instance + pg type parsers (dates stay text, bigint → Number)
  config/env.js                     # reads and checks env vars once, at startup
  routers/v1/<x>.router.js          # paths + middleware only; barrel index.js
  controllers/v1/<x>.controller.js  # HTTP only: read req, call one service, sendSuccess(...); no try/catch
  services/
    sync.service.js                 # writeForUser: THE write path for synced data (user lock + sync_changes); push, pull
    syncEntity.service.js           # per-entity version rules for push; record loading for pull
    record.service.js               # createRecordService: CRUD with optimistic concurrency for a synced entity
    auth.service.js / otp.service.js  # register, log in, 2FA, password reset; OTP create/verify
    mail.service.js                 # nodemailer (console fallback in development)
    maintenance.service.js          # hourly cleanup: expired sessions, old OTPs, rate-limit rows, stale unverified users, old access logs
    access.service.js               # access logs + active sessions (Security screen)
    deepseek.service.js             # the LLM client: completeJson (JSON mode, retries, AI_UNAVAILABLE / AI_BAD_RESPONSE)
    receipt.service.js              # receipt interpretation: prompt, request and answer checks
    riskEngine.service.js           # spawns engine/risk_simulation.py (no shell, timeout, output cap, concurrency limit)
    riskAnalysis.service.js         # risk analysis: snapshot → engine input → engine → DeepSeek narrative (placeholders) → cache
    <x>.service.js                  # business rules, validation, transactions
  models/
    codecs.js                       # wire <-> column converters (uuid, text, integer, boolean, rate, date, …)
    table.model.js                  # defineTable: data-access functions for a single-table synced entity
    <x>.model.js                    # one per table/aggregate; account.model.js joins its 4 subtype tables
  middlewares/                      # auth (verifyAuthorization), error (handleError, handleNotFound), rateLimit (rateLimit, byIp, byBodyEmail, byUser), access (recordSyncAccess)
  utils/                            # http.error.js (HttpError + helpers), response.handler.js (envelopes), crypto.handler.js, input.handler.js
```

- Routes are versioned: everything is mounted under `/api/v1/...` from `src/routers/v1/index.js`; controllers are versioned the same way. Services and models are not versioned.
- Every route except `/api/v1/auth/*` goes through `verifyAuthorization`, which verifies the access token and sets `req.user = { id, sessionId }` (`id` = `users.id`, `sessionId` = `sessions.id`).
- **Errors are thrown, not sent.** Services throw `HttpError` (`badRequest`, `unauthorized`, `forbidden`, `notFound`, `conflict`, `unprocessable`, `tooManyRequests` from `src/utils/http.error.js`); Express 5 forwards rejected promises to `handleError`, which also maps PostgreSQL errors (unique → 409 `DUPLICATE`, FK/RESTRICT → 409 `REFERENCE_VIOLATION`, CHECK → 422 `CONSTRAINT_VIOLATION` with the constraint name in `details`) and hides everything else behind a 500 `INTERNAL_ERROR`.
- **Every query is scoped by the authenticated user**: model functions take `userId` first. Never trust a `user_id` sent in a body or a sync payload. The composite foreign keys `(user_id, x_id)` make cross-user references impossible at the database level as well.
- Models take an optional Knex executor (`db = knex`) as their last parameter so a service can pass a transaction (`trx`) through several models.
- Models speak the **wire format** (the app's SQLite row as JSON) in both directions; the column map in each model whitelists and converts every field. Services never see raw rows.
- A new synced entity = a model (`defineTable({ table, columns })`, or hand-written like `account.model.js` for multi-table entities) + a service (`createRecordService({ model, entityType, label, validate, beforeRemove })`) + controller + router.

### Current routes

- `/api/v1/auth` (flows and rate limits in `.claude/rules/api.md`):
  - `POST /register` `{ name, email, password }` → 200 `data: { expires_in_seconds, resend_after_seconds }` and emails a `verify_email` OTP.
  - `POST /login` `{ email, password }` → 200 `data: { user, tokens }`, or, with two-factor on, `data: { two_factor_required: true, expires_in_seconds, resend_after_seconds }` and an emailed code.
  - `POST /otp/request` `{ identifier, channel: 'email', purpose }` → 200 delivery info (same answer whether or not the account exists). `purpose` = `verify_email` | `password_reset` | `two_factor_authentication`.
  - `POST /otp/verify` `{ identifier, purpose, otp }` → `verify_email`: 201 `{ user, tokens }`; `two_factor_authentication`: 200 `{ user, tokens }`; `password_reset`: 200 `{ verification_token, expires_in_seconds: 600 }`.
  - `POST /password/reset` `{ verification_token, new_password }` → 200 (single use; signs out every session). 422 `INVALID_VERIFICATION_TOKEN`, `WEAK_PASSWORD`, or `SAME_PASSWORD` (the current password; the token stays usable).
  - `POST /refresh` `{ refresh_token }` → `data: { tokens }` (rotates the refresh token); `POST /logout` `{ refresh_token }`.
  - `user` = `{ id, name, email, created_at }`; `tokens` = `{ access_token, refresh_token, token_type: 'Bearer' }`.
- `/api/v1/user`: `GET /` (profile), `PATCH /name` `{ name, version }`, `PATCH /email` `{ email, current_password, version }`, `PATCH /password` `{ current_password, new_password }` (signs out every other session), `PATCH /two-factor` `{ enabled, current_password }`, `DELETE /`. Responses carry `data: { user }`. Also `GET /access-logs?limit=&before=`, `GET /sessions` and `DELETE /sessions/:id` (2026-12-12, see `api.md`).
- CRUD for `/api/v1/accounts`, `/categories`, `/transactions`: `GET /`, `GET /:id`, `POST /` (the client may send its own `id`), `PATCH /:id` (partial; body must include the base `version`), `DELETE /:id?version=<base version>`. Responses carry `data: { accounts }`, `{ account }` and so on. A stale version → 409 `VERSION_CONFLICT` with the server's record in `error.details.record`. Transfer legs are refused (422 `TRANSFERS_NOT_SUPPORTED`): they go through sync.
- `/api/v1/ai`: `POST /receipts/interpret` → `data: { receipt }` (DeepSeek; see `api.md` → AI proxy).
- `/api/v1/ai` (DeepSeek through `deepseek.service.js`; 503 `AI_UNAVAILABLE` without `DEEPSEEK_API_KEY`): `POST /receipts/interpret` (30/h per user) and `POST /chat` (2026-12-12, 60/h per user, plus a **daily token allowance**: `AI_CHAT_TOKEN_LIMIT`, default 10000 tokens per user per 24-hour window, table `ai_token_usage`): `{ messages: [{ role: 'user'|'assistant', content }], now?, language? }` → `data: { message: { role: 'assistant', content }, usage }`, or 429 `AI_QUOTA_EXCEEDED` once the allowance is used up; `GET /chat/usage` → `data: { usage: { limit_tokens, used_tokens, remaining_tokens, resets_at } }`. The chat reads **only the caller's** data (`financialSnapshot.model.js`, one read-only snapshot) into a system prompt that makes the model introduce itself as **Fundsy** (never DeepSeek); see `api.md` → AI proxy.
- `/api/v1/ai/risk-analysis` (2026-12-12, user-approved): `POST /` (10/h per user) runs the simulation and returns `data: { analysis }`; `GET /latest` returns the newest stored one (or `null`). See `api.md` → Risk analysis.
- `/api/v1/sync`: `POST /push` `{ operations }` → `data: { results }`; `GET /changes?since=&limit=` → `data: { changes, cursor, has_more }` (see below). The app writes through sync, so the CRUD routes are secondary.

### Database

The PostgreSQL schema **mirrors the app's SQLite schema** (`../fundsy/lib/core/database/database_schema.dart`, version 5), table by table and column by column, plus `user_id` on every synced row and server-only tables (`users`, `sessions`, `user_preferences`, `sync_changes`, `sync_operations`, `otp_codes`, `rate_limits`, `access_logs`, `risk_analyses`). It is built by the migrations in `database/migrations/` (2026-12-12, never run against a shared database yet). The schema, type mapping and constraints are in `.claude/rules/schema.md`. Database and Knex conventions are in `.claude/rules/database.md`.

Synced tables: `categories`, `accounts` (+ subtypes `cash_accounts`, `credit_accounts`, `liability_accounts`, `loan_accounts`), `monthly_budget_allocations`, `goals`, `scheduled_transactions`, `transactions`, `transfers`, `reminders`. The app's `profile` entity maps to `users`, `preferences` to `user_preferences`. The app's device-local tables (`notifications`, `scheduled_notifications`, `sync_outbox`) are **not** mirrored.

### Sync (summary)

Full protocol: `.claude/rules/sync.md`.

- **Push** `POST /api/v1/sync/push`: the app sends up to 100 outbox operations `{ operation_id, operation_type: insert|update|delete, entity_type, entity_id, payload, base_version }` and gets **one outcome per operation, in the same order**: `accepted`, `conflict` or `failed`. Operations are idempotent by `operation_id`.
- **Pull** `GET /api/v1/sync/changes?since=<cursor>`: the server keeps a **per-user change counter** (`users.sync_seq`) and a **change index** (`sync_changes`, one row per entity: its latest `seq`, `version` and whether it was deleted). A pull is one indexed range scan, `WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?`, followed by one `whereIn` fetch per entity type. The server **never scans or diffs whole tables** to work out what changed, and the device never re-downloads rows it already has. `since=0` is the first full download, through the same code path.
- Every write to a synced table, **from any endpoint**, goes through `writeForUser` (`src/services/sync.service.js`): it locks the user row, and its `recordChange` takes the next `seq` and upserts `sync_changes` in the same database transaction. A write that skips it is invisible to the user's other devices. Dependants that the database would cascade (budget allocations, reminders, opening balances) are deleted explicitly with `removeRecords` so each gets a tombstone.
- Push and pull are built (`sync.service.js`, `syncEntity.service.js`). The CRUD routes, profile changes and email verification record their changes through the same path.

## Core rules (apply everywhere)

- **The app's schema is the contract.** Column names, enum values (`snake_case`), nullability and CHECK rules match `../fundsy/lib/core/database/database_schema.dart`. The sync wire format is that SQLite row as JSON (see `sync.md`). When the app's schema changes, update `schema.md`, add a Knex migration and update the model's column map together. Never rename a column on one side only.
- **Never store derived values** (balances, spending, money bag). Read them from the views.
- **Money is never a float.** Minor units are `bigint` in PostgreSQL and integer `Number`s in JS (safe up to 2^53). Rates/percentages are `numeric(9,6)`. Never do money arithmetic on rates in JS floats; leave money math to the app or to SQL.
- **Dates**: values the user picks are local wall-clock values with no offset (`date`, `timestamp without time zone`); audit timestamps are `timestamptz` (UTC). The wire format is text (`YYYY-MM-DD`, `YYYY-MM-DDTHH:MM:SS`, ISO-8601 UTC with `Z`), never a JS `Date` for local values (see `database.md` → type parsers).
- **Parameterized SQL only** (Knex builder or bindings). Validate and whitelist every column taken from a request; never spread `req.body` into an insert/update.
- **Privacy**: this is financial data. Never log request bodies, sync payloads, prompts, LLM answers, amounts, account names, tokens or passwords. Log error codes, statuses and IDs only. `KNEX_DEBUG=true` prints every query with its bindings: keep it off when working with real data. Send the AI provider only the fields a feature needs.
- **AI output is advisory.** The server never creates, edits or deletes a user's records from an LLM answer; it returns proposals for the app to confirm.
- **Don't add, remove or upgrade dependencies without asking.** Prefer what's installed and built-in Node APIs (`node:crypto`, `node:test`).
- **Ask before** schema changes beyond mirroring the app, changes to the sync protocol (the app's team implements the client side against it), new endpoints the app hasn't asked for, and cross-cutting refactors.
- **Only touch files the task needs.** Never run repo-wide rewriting tools (`npm run prettier`, `npm run lint:fix`, bulk `sed`): scope Prettier and ESLint fixes to the files you changed. Much of the work is uncommitted, so a bad bulk rewrite can't be undone with git.

## Code style

Enforced by `.prettierrc`: **tabs** (width 2), **single quotes**, **semicolons**, **no trailing commas**, print width **200**, **LF** line endings. Format only your own files with `npx prettier --write <paths>`. ESLint uses `js/recommended` with Node globals.

- Arrow functions assigned to `const`; named exports gathered **at the bottom** of the file: `export { getAccounts, getAccount };`. Routers `export default router`. Barrel `index.js` files re-export a folder (`export * as accountController from './account.controller.js';`).
- File names: `<resource>.<layer>.js` in lowerCamelCase for multi-word resources (`account.router.js`, `scheduledTransaction.service.js`). Controllers/services/models are imported as namespaces: `import * as accountService from '../../services/account.service.js';`.
- JS identifiers are `camelCase`; **database columns and the sync wire format are `snake_case`**. Convert only in models (a column map per entity), not with a global Knex `wrapIdentifier` / `postProcessResponse` hook, because sync payloads must stay `snake_case` end to end.
- `async`/`await` only, no `.then()` chains. No `try { … } catch (error) { throw error; }`; catch only to translate a specific error (e.g. `23505` on `uq_users_email` → `email_taken`).
- **Every JSON key the API reads or writes is `snake_case`**: records, request fields (`current_password`, `refresh_token`), tokens, `created_at`, `expires_in_seconds`. Error codes are `UPPER_SNAKE_CASE`.
- Responses are JSON, built by `src/utils/response.handler.js`. Success: `{ status: 'success', message?, data? }` (`GET`s omit `message`). Error: `{ status: 'error', error: { code, message, details? } }` (`details` holds a conflict's current `record`, a database rule's `constraint`, or `retry_after_seconds`). Status codes: 400 malformed request (bad JSON, bad id, body not an object), 401 missing/invalid/expired token or bad credentials, 403 wrong current password or unverified email, 404 not found (also for other users' records), 409 conflict/duplicate/still referenced, 413 body too large, 422 well-formed but invalid values (validation, wrong OTP, CHECK violation), 429 rate limited (with `Retry-After`), 500 unexpected. Don't leak internal error messages or stack traces.
- Comments explain _why_ (a rule, a constraint, a protocol detail), not what the line does. JSDoc the model and service functions whose parameters aren't obvious.

## Known in-progress issues (don't "fix" silently; mention them when relevant)

- The app's sync client is built (push, pull and conflict resolution, 2026-12-12; conflicts: newest edit wins, see `sync.md`). Budget allocations, goals, scheduled transactions, transfers, reminders and preferences are written only through push (no REST routes).
- Access tokens are checked without a database query, so after logout, a password change, a reset or signing a device out from the session list, an access token keeps working until it expires (≤ 15 min).
- Registering again with an email that isn't verified yet replaces that registration's name and password (so a typo'd sign-up can be redone). Until the owner verifies, someone else could do the same; only the mailbox owner can finish verification, though.
- `PATCH /user/email` changes the email after a password check, without an OTP to the new address. Ask before adding a verification step.
- OTP emails are plain text + simple HTML, English only.
- DeepSeek model names come from its docs as read on 2026-12-12 (`deepseek-flash`, `deepseek-v4-pro`); if DeepSeek renames them, set `DEEPSEEK_MODEL`. The receipt prompt was checked against a mock, not yet against the real model with real receipts.
- Foreign keys use Knex's generated names, which PostgreSQL truncates at 63 characters (e.g. `cash_accounts_user_id_interest_category_id_interest_category_ty`). Harmless, but match on SQLSTATE rather than on those names.
- Git has `core.autocrlf=true` on this machine and warns about LF→CRLF; Prettier enforces LF. Keep files LF.
- `README.md` is empty.
- Risk analysis (2026-12-12): the DeepSeek prompt was checked only against hand-written answers, not the real model (no key on the dev machine). Scheduled transactions are not simulated separately (posted ones are already in the history). Loans with weekly/bi-weekly/semi-monthly cycles are simulated as an equivalent monthly payment.

## Workflow

- **Never commit or push unless asked.** When asked, use Conventional Commits with a scope, matching history: `feat(sync): ...`, `fix(auth): ...`, `refactor(database): ...`.
- Before reporting a change as done: run `npm run lint`, `npx prettier --check` on the changed files, and (once tests exist) the relevant tests, and report the real results. For schema work, run the migration up **and** down against a disposable database and say so; if you couldn't (no database available), say that instead.
- Keep changes scoped. Ask before cross-cutting refactors, schema changes, protocol changes or new dependencies.
- Layer-specific rules live in `.claude/rules/` and load automatically when you touch matching files: `database.md` (Knex, migrations, types), `schema.md` (the target PostgreSQL schema), `sync.md` (the sync protocol), `api.md` (routes, controllers, auth, errors).
