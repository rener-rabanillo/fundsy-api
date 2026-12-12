---
paths:
  - 'src/**/*sync*'
  - 'src/models/**'
  - 'src/services/**'
  - 'database/**'
---

# Sync protocol

Designed on 2026-12-12 for the app's existing push side (`../fundsy/lib/core/sync/`: `SyncOutbox`, `OutboxQueue`, `SyncService`, `SyncRemoteDatasource`) and its pull side, which doesn't exist yet. **Implemented** on the server: `src/services/sync.service.js` (`writeForUser`, `push`, `pull`), `src/services/syncEntity.service.js` (the per-entity rules below), `sync.controller.js` / `sync.router.js`. The app team builds its client against this, so **changes to the wire format or the rules below need the user's approval** and must be described to the app team.

## Goals

- The app stays offline-first: the server never blocks a local write, and every push or pull can be retried safely.
- **No full-table scans or diffs to find changes.** Each user has a change counter. Every write takes the next number, so "what changed since N" is a single indexed range scan, and a device downloads only rows changed since its last pull.
- Optimistic concurrency through each row's `version`: a write is applied only if it was based on the version the server holds.

## Server tables

```sql
-- One row per entity the user has ever had: its latest change number and state.
-- A delete leaves the row with operation = 'delete' (the tombstone). Upserted on every change.
CREATE TABLE sync_changes (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  operation text NOT NULL,                 -- 'upsert' | 'delete'
  version integer NOT NULL,                -- the entity's version after this change
  seq bigint NOT NULL,                     -- from users.sync_seq
  changed_at timestamptz(3) NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, entity_type, entity_id),
  CONSTRAINT uq_sync_changes_seq UNIQUE (user_id, seq),   -- the pull index
  CONSTRAINT check_sync_changes_entity_type CHECK (entity_type IN ('account', 'category', 'budget_allocation', 'goal', 'transaction', 'transfer', 'scheduled_transaction', 'reminder', 'profile', 'preferences')),
  CONSTRAINT check_sync_changes_operation CHECK (operation IN ('upsert', 'delete')),
  CONSTRAINT check_sync_changes_version CHECK (version >= 0)
);

-- Pushed operations the server accepted, so a retried push returns the same outcome without reapplying it.
CREATE TABLE sync_operations (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  operation_id uuid NOT NULL,
  processed_at timestamptz(3) NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, operation_id)
);
```

`users.sync_seq` (see `schema.md`) holds the last change number handed out for the user.

Because `sync_changes` keeps **one row per entity** (an upsert moves the entity's `seq` forward), its size grows with the number of entities the user has, not with how often they edit. `sync_operations` can be pruned after 30 days: the app gives up on an operation after 10 failed attempts.

### Entity types → tables

| `entity_type`           | Server tables                                   | Notes                                                                                              |
| ----------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `account`               | `accounts` + one of the 4 subtype tables        | One payload: the `accounts` columns merged with the subtype columns (minus `account_id`).          |
| `category`              | `categories`                                    |                                                                                                    |
| `budget_allocation`     | `monthly_budget_allocations`                    |                                                                                                    |
| `goal`                  | `goals`                                         |                                                                                                    |
| `transaction`           | `transactions`                                  | Transfer legs are separate `transaction` operations.                                               |
| `transfer`              | `transfers`                                     | Always pushed after both legs (the app orders the outbox by `created_at`).                         |
| `scheduled_transaction` | `scheduled_transactions`                        |                                                                                                    |
| `reminder`              | `reminders`                                     |                                                                                                    |
| `profile`               | `users` (`name`; `email` is ignored: read-only) | `entity_id` must equal `req.user.id`.                                                              |
| `preferences`           | `user_preferences`                              | `entity_id` = profile id = `req.user.id`. Last-writer-wins: the app always sends `base_version` 0. |

## Wire format

A payload is **the app's SQLite row as JSON**, exactly as `SyncOutbox.encodePayload` builds it: `snake_case` column names, UUID strings for IDs, `0`/`1` for booleans, integer minor units, dates and local date-times as text, audit timestamps as UTC text with `Z`. Pulled records use the same shape, so the app can write them straight into SQLite.

- Each entity type has a **column whitelist** in its model. Unknown keys are ignored; `user_id` is never taken from the payload (it is `req.user.id`). `id` must equal the operation's `entity_id`.
- Convert at the model boundary only: `0`/`1` ↔ `boolean` (accept `true`/`false` too: the `preferences` payload sends real booleans), local `'YYYY-MM-DDTHH:MM:SS'` ↔ `timestamp without time zone` (output with the `T`), rates ↔ `numeric` (output as a JSON number).
- The `preferences` payload is `{ theme, language, currency_code, notifications_enabled }`. A pulled `preferences` record is the same plus the server's `version` and `updated_at` (`preferences.model.js`: `find`, `upsert`). A user who never pushed preferences has no row and no change entry.

## Push: `POST /api/v1/sync/push`

Request (at most 100 operations, the app's `SyncService.batchSize`; set the JSON body limit for this route to about 1 MB):

```json
{
	"operations": [
		{
			"operation_id": "0193…",
			"operation_type": "insert",
			"entity_type": "transaction",
			"entity_id": "0193…",
			"base_version": 0,
			"payload": { "id": "0193…", "account_id": "…", "kind": "standard", "occurred_at": "2026-12-12T08:30:00", "debit": 15000, "credit": null, "version": 0 }
		}
	]
}
```

`payload` is `null` for deletes (ignored if sent). The app stores it as a JSON string; the client may send that string or the parsed object.

Request validation (a malformed operation is a client bug, so the **whole request** is refused, nothing applied): `operations` must be an array of at most 100 → otherwise 422 `INVALID_OPERATION` / `TOO_MANY_OPERATIONS`. Each operation needs a UUID `operation_id` and `entity_id`, a known `operation_type` and `entity_type`, an integer `base_version >= 0`, and an object payload for inserts and updates → otherwise 422 `INVALID_OPERATION` with `details: { index, field }`. The route has its own 1 MB JSON limit (`app.js` mounts the sync router before the global 100 KB parser).

Response `200` in the standard envelope (`{ "status": "success", "data": … }`, see `api.md`; the examples here show only `data`), **one result per operation, in request order** (the app maps them by index):

```json
{
	"data": {
		"results": [
			{ "operation_id": "0193…", "outcome": "accepted", "version": 1 },
			{ "operation_id": "0193…", "outcome": "conflict", "version": 4, "record": { "…": "the server's current row, or null if it was deleted" } },
			{ "operation_id": "0193…", "outcome": "failed", "code": "CONSTRAINT_VIOLATION", "constraint": "check_transactions_amount" }
		]
	}
}
```

- `accepted`: applied, or already applied (same `operation_id`, or a deterministic-ID row that already exists). `version` is the entity's version now (`null` for a delete of something the server never had). The app deletes the outbox row.
- `conflict`: the server holds a different version. The app keeps the row as `conflict`; `record` lets it resolve without waiting for a pull.
- `failed`: invalid or not applicable yet. The app retries it later. `code` is one of the API's error codes, plus `constraint` when a database rule failed; never the payload or SQL text:
  - `INVALID_PAYLOAD`: a field has the wrong JSON type, `payload.id` ≠ `entity_id`, or a profile `name` is blank.
  - `NOT_FOUND`: an update of a record the server never had, or a `profile` / `preferences` operation whose `entity_id` isn't the signed-in user.
  - `NOT_SUPPORTED`: deleting `profile` or `preferences`.
  - `CONSTRAINT_VIOLATION` (+ `constraint`), `REFERENCE_VIOLATION` (missing parent, or still referenced), `DUPLICATE`, `MISSING_VALUE`, `INVALID_VALUE`: the database refused the row (same mapping as `api.md`).
- There is no cursor in the push response: a device's pull cursor only moves through pulls, or it would skip other devices' changes.
- A request-level problem (bad token, malformed body) is a normal 4xx with no `results`. 5xx means nothing in the batch is known to be applied; the app retries the batch, and `operation_id` makes that safe.

### Applying a batch

All in one database transaction, in request order:

1. `SELECT sync_seq FROM users WHERE id = ? FOR UPDATE`. This row lock **serializes all writes of one user**, so change numbers are handed out in commit order. A pull can therefore never skip a change that commits later with a lower number. Writes of different users don't block each other.
2. For each operation, inside a savepoint (a nested `trx.transaction()` in Knex), so a failing operation rolls back alone:
   - If `(user_id, operation_id)` is in `sync_operations` (looked up for the whole batch in one query) → `accepted`, change nothing.
   - Read the current row (one primary-key lookup), validate the payload against the whitelist and convert it.
   - Apply the version rules below. On success: `seq = seq + 1`; upsert `sync_changes (entity_type, entity_id, operation, version, seq)`; insert `sync_operations` (accepted operations only: a conflict or failure is evaluated again when retried).
   - An `HttpError` (invalid payload) or a data error from PostgreSQL (`fromPostgresError`) → roll back to the savepoint → `failed`. Any other error aborts the whole batch with a 500 (nothing applied).
3. `UPDATE users SET sync_seq = <last seq>`, commit, return the results.

A change recorded in a savepoint that is rolled back leaves a gap in the `seq` numbers. Pulls only compare with `>`, so gaps are harmless.

### Version rules

`base_version` is the version the device last had from the server. The app bumps its local `version` on every edit and merges repeated edits into one pending operation that keeps the **original** `base_version`, so `payload.version` can be more than `base_version + 1`. The server stores `payload.version`, so both sides end up with the same number. One exception: the app merges a delete followed by a re-insert of the same id into an `update` that keeps the delete's `base_version` with the new row's (lower) version, so an update stores `max(payload.version, base_version + 1)` and the version never moves backwards. A missing `payload.version` counts as 0.

| Operation | Server row                                                            | Outcome                                                                  |
| --------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `insert`  | missing                                                               | insert → `accepted`                                                      |
| `insert`  | exists with the same `automation_fingerprint` / `import_fingerprint`  | `accepted`, row unchanged (another device posted the same automated row) |
| `insert`  | exists, `version = 0` (e.g. a default category seeded on two devices) | overwrite with the payload → `accepted`                                  |
| `insert`  | exists, `version > 0`                                                 | `conflict` + `record`                                                    |
| `update`  | `version = base_version`                                              | update (merged over the current row) → `accepted`                        |
| `update`  | `version <> base_version`                                             | `conflict` + `record`                                                    |
| `update`  | missing, tombstone in `sync_changes`                                  | `conflict`, `record: null` (deleted on another device)                   |
| `update`  | missing, never seen                                                   | `failed` (`NOT_FOUND`; its insert may still be on the way)               |
| `delete`  | `version = base_version`                                              | delete, tombstone `version = base_version + 1` → `accepted`              |
| `delete`  | missing                                                               | `accepted` (already deleted)                                             |
| `delete`  | `version <> base_version`                                             | `conflict` + `record` (edited elsewhere after this device saw it)        |

- `preferences`: upsert, `version = version + 1` (1 on the first write), always `accepted`. `entity_id` must be the user's id. Can't be deleted.
- `profile`: only `name` changes (trimmed, 1–50 characters); `email` in the payload is ignored. `entity_id` must be the user's id. An `insert` (the app creates its profile row at version 0) is treated like an update based on version 0. Can't be deleted (`DELETE /user` deletes the account).
- `account`: write `accounts` and the subtype row together. If `type` moves to a different subtype table, delete the old subtype row first (`schema.md`).
- Deleting a row that other rows still reference (e.g. an account with transactions) violates a `RESTRICT` FK → `failed`. The app deletes dependants (reminders, opening balance, allocations) explicitly before the parent, so their operations arrive first.
- Rows the database would delete along with a record (`ON DELETE CASCADE`) are deleted explicitly first, each with a tombstone, so the change index never lists a row that is gone: an account's scheduled transactions, a category's budget allocations, a transaction's transfer link (`dependants` in `syncEntity.service.js`). Devices cascade the same rows locally when they apply the parent's delete, so the extra tombstones are no-ops there.
- How the **app** resolves a `conflict` (decided by the user 2026-12-12, built in `../fundsy/lib/core/sync/sync_store.dart`): **newest edit wins**, automatically. The app compares its payload's `updated_at` with the conflict `record`'s. If its edit is newer, it pushes it again with `base_version` = the server's `version` (as an `insert` when `record` is null: an edit beats a delete made elsewhere). Otherwise it writes the `record` locally and drops its operation; a local delete always loses to a server edit. The server only reports conflicts; ask before adding server-side merging.

## Pull: `GET /api/v1/sync/changes?since=<cursor>&limit=<n>`

`since` = the last `cursor` the device stored (`0` on a new device or after reinstall). `limit` defaults to 500, max 1000. Bad values → 422 `INVALID_SINCE` / `INVALID_LIMIT`. A `since` greater than the user's `sync_seq` (a cursor the server never handed out, e.g. after a restore from backup) → 409 `RESYNC_REQUIRED`: the device pulls again from `since=0`.

```json
{
	"data": {
		"changes": [
			{ "seq": 1201, "entity_type": "account", "entity_id": "0193…", "operation": "upsert", "version": 3, "record": { "…": "full row, wire format" } },
			{ "seq": 1202, "entity_type": "reminder", "entity_id": "0193…", "operation": "delete", "version": 2, "record": null }
		],
		"cursor": 1202,
		"has_more": false
	}
}
```

Implementation (in a `REPEATABLE READ`, read-only transaction, so the change index and the rows come from one snapshot):

1. `SELECT entity_type, entity_id, operation, version, seq FROM sync_changes WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ? + 1` (index `uq_sync_changes_seq`; the extra row tells you `has_more`).
2. Group the upserts by `entity_type` and load each group with **one** query: `whereIn('id', ids).andWhere('user_id', userId)` (accounts join their subtype tables).
3. `cursor` = the last returned `seq` (or `since` when nothing changed).
4. An `upsert` entry whose row no longer exists (removed without a tombstone, which only a cascade could do) is returned as a `delete` with `record: null`.

Records: table entities as in the push payload; `profile` = `{ id, name, email, version, created_at, updated_at }`; `preferences` = `{ theme, language, currency_code, notifications_enabled, version, updated_at }`.

A device that is up to date costs one index probe that returns nothing. No timestamps are compared and no table is scanned. Never use `updated_at` as a sync cursor: those are the devices' clocks.

### What the app must do (for the app team; the server relies on it)

- **Push first, then pull**, and keep pulling while `has_more` is true.
- Apply **all pages of one pull in one SQLite transaction** with `PRAGMA defer_foreign_keys = ON`, and store the new cursor in that same transaction. An entity's `seq` moves forward when it is edited, so a child row can come before its parent (an account created, then a transaction, then the account renamed: the transaction has the lower `seq`). Deferred FK checks at commit handle that, and the cursor never moves past changes that weren't applied.
- Skip a pulled change when the entity has a pending outbox row (the local edit wins until its push is answered), or when `version <= local version` (this is how a device's own pushes come back as no-ops).
- Upsert with `UPDATE` then `INSERT` when no row was updated. Never use `INSERT OR REPLACE`: SQLite implements it as delete + insert, which fires `ON DELETE CASCADE` on the children (an account's subtype row, a transfer's link). SQLite 3.18 has no `ON CONFLICT … DO UPDATE`.
- Apply pulled rows **without** writing to `sync_outbox` (they came from the server).

## Rules for server code

- **Every write to a synced table runs inside `writeForUser(userId, async (trx, recordChange) => { … })`** (`src/services/sync.service.js`). It opens the transaction, locks the user row (`syncModel.lockUser`), and after each write you call `recordChange(entityType, entityId, 'upsert' | 'delete', version)`, which takes the next `seq` and upserts `sync_changes`; `users.sync_seq` is saved at the end. For a delete, `version` is the deleted version + 1. Pass the executor as a fifth argument when writing in a savepoint. The CRUD routes (`record.service.js`), profile changes (`user.service.js`), email verification and push all use it. A write that skips it never reaches the user's other devices.
- Delete dependants explicitly with `removeRecords` (`record.service.js`) inside the same `writeForUser`, so each gets a tombstone: an account's reminders and opening balance, a category's budget allocations.
- Never delete synced rows with triggers or by relying on cascades from another entity (except deleting the whole user). Cascades that only remove rows the app also cascades locally (subtype rows, transfer links) are fine.
- Pull loads records with one query per entity type per page. Push does one primary-key read and its writes per operation (each in its own savepoint) and looks up already-processed operations for the whole batch at once. No per-row network calls.
- `sync_operations` rows older than 30 days are deleted by the maintenance job.
- Never log payloads or records. Log `operation_id`, `entity_type`, the outcome and the error code.

## Optional, later (ask first)

- Retention: prune tombstones older than N days and store a `users.sync_floor_seq`. A pull with `since < floor` returns `409` `RESYNC_REQUIRED` (already used for a cursor ahead of the server), and the app re-downloads from `since=0`.
- Faster first download: when `since=0`, return entities in dependency order (categories, accounts, scheduled transactions, transactions, transfers, allocations, goals, reminders) instead of `seq` order.
- Push notifications or a long-poll to tell devices that `sync_seq` moved, instead of pulling on a timer.
