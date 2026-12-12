import createKnex from 'knex';
import pg from 'pg';
import config from '../../database/knexfile.js';

// Type parsers, registered before the first connection. Local dates and date-times the user picked must never pass
// through a JS Date (it would shift them by the server's time zone), and every value leaves in the app's wire format.
const { builtins } = pg.types;

// date → 'YYYY-MM-DD', as stored.
pg.types.setTypeParser(builtins.DATE, (value) => value);

// timestamp without time zone → 'YYYY-MM-DDTHH:MM:SS' (local wall-clock time, no offset).
pg.types.setTypeParser(builtins.TIMESTAMP, (value) => value.replace(' ', 'T'));

// timestamptz → 'YYYY-MM-DDTHH:MM:SS.sssZ' (UTC), the format of the app's audit timestamps.
pg.types.setTypeParser(builtins.TIMESTAMPTZ, (value) => new Date(value).toISOString());

// bigint → Number. Money in minor units and change numbers stay far below 2^53.
pg.types.setTypeParser(builtins.INT8, (value) => Number(value));

// numeric is left as a string here; models convert rates to numbers.

const knex = createKnex(config[process.env.NODE_ENV || 'development']);

export default knex;
