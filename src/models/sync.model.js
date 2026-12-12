import knex from '../config/database.js';

/**
 * Locks the user row for the rest of the transaction and returns its change counter. The lock serializes all
 * writes of one user, so change numbers are handed out in commit order (see .claude/rules/sync.md).
 *
 * @returns {Promise<number | null>} users.sync_seq, or null if the user doesn't exist
 */
const lockUser = async (userId, db = knex) => {
	const user = await db('users').where({ id: userId }).forUpdate().first('sync_seq');
	return user ? user.sync_seq : null;
};

const saveSeq = async (userId, seq, db = knex) => db('users').where({ id: userId }).update({ sync_seq: seq });

/**
 * Records the latest change of one entity: one row per entity, moved forward on every change. A delete leaves the
 * row as a tombstone.
 *
 * @param {string} userId
 * @param {{ entity_type: string, entity_id: string, operation: 'upsert' | 'delete', version: number, seq: number }} change
 * @param {import('knex').Knex} [db]
 */
const recordChange = async (userId, change, db = knex) =>
	db('sync_changes')
		.insert({ ...change, user_id: userId })
		.onConflict(['user_id', 'entity_type', 'entity_id'])
		.merge({ operation: change.operation, version: change.version, seq: change.seq, changed_at: knex.fn.now(3) });

/** The user's last change number, without a lock (for pulls). Null if the user doesn't exist. */
const findSeq = async (userId, db = knex) => {
	const user = await db('users').where({ id: userId }).first('sync_seq');
	return user ? user.sync_seq : null;
};

/** One entity's entry in the change index (its latest change, or its tombstone), or null if it was never synced. */
const findChange = async (userId, entityType, entityId, db = knex) =>
	(await db('sync_changes').where({ user_id: userId, entity_type: entityType, entity_id: entityId }).first('operation', 'version', 'seq')) ?? null;

/** A page of the change index after `since`, in change order: one range scan on uq_sync_changes_seq. */
const findChangesSince = async (userId, since, limit, db = knex) =>
	db('sync_changes').where({ user_id: userId }).andWhere('seq', '>', since).orderBy('seq').limit(limit).select('seq', 'entity_type', 'entity_id', 'operation', 'version');

/**
 * Which of these pushed operations were already applied.
 *
 * @returns {Promise<Set<string>>}
 */
const findProcessedOperations = async (userId, operationIds, db = knex) => {
	if (operationIds.length === 0) {
		return new Set();
	}
	const rows = await db('sync_operations').where({ user_id: userId }).whereIn('operation_id', operationIds).select('operation_id');
	return new Set(rows.map((row) => row.operation_id));
};

const insertOperation = async (userId, operationId, db = knex) => db('sync_operations').insert({ user_id: userId, operation_id: operationId });

/** For the maintenance job: the app gives up on an operation long before this. */
const removeOldOperations = async (olderThanDays, db = knex) =>
	db('sync_operations')
		.where('processed_at', '<', knex.raw('now() - make_interval(days => ?)', [olderThanDays]))
		.del();

export { lockUser, saveSeq, recordChange, findSeq, findChange, findChangesSince, findProcessedOperations, insertOperation, removeOldOperations };
