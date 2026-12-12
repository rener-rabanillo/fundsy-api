import { badRequest, unprocessable } from '../utils/http.error.js';

// Converters between the wire format (the app's SQLite row as JSON: snake_case keys, UUID strings, 0/1 booleans,
// integer minor units, dates as text) and PostgreSQL column values. Every codec accepts null (NOT NULL is the
// database's job) and rejects values of the wrong type with a 422.
//
// `parse` turns a wire value into a column value; `format` turns a column value (as the pg type parsers in
// src/config/database.js return it) into a wire value.

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const LOCAL_DATE_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;
const UTC_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/;

const invalid = (column) => unprocessable('INVALID_PAYLOAD', `Invalid value for ${column}.`);

const identity = (value) => value;

const define = (isValid, convert = identity) => ({
	parse: (value, column) => {
		if (value === null) {
			return null;
		}
		if (!isValid(value)) {
			throw invalid(column);
		}
		return convert(value);
	},
	format: identity
});

const isUuid = (value) => typeof value === 'string' && UUID_PATTERN.test(value);

const uuid = define(isUuid, (value) => value.toLowerCase());

const text = define((value) => typeof value === 'string');

const integer = define((value) => Number.isSafeInteger(value));

// SQLite booleans are 0/1; real booleans are accepted too (the app's preferences payload uses them).
const boolean = {
	parse: (value, column) => {
		if (value === null) {
			return null;
		}
		if (value === 0 || value === 1 || typeof value === 'boolean') {
			return Boolean(value);
		}
		throw invalid(column);
	},
	format: (value) => (value === null || value === undefined ? value : Number(value))
};

// numeric(9,6) rates and percentages. pg returns numeric as a string; the wire carries a JSON number.
const rate = {
	parse: define((value) => typeof value === 'number' && Number.isFinite(value)).parse,
	format: (value) => (value === null || value === undefined ? value : Number(value))
};

const date = define((value) => typeof value === 'string' && DATE_PATTERN.test(value));

// Local wall-clock date-time, no offset: 'YYYY-MM-DDTHH:MM:SS'.
const localDateTime = define((value) => typeof value === 'string' && LOCAL_DATE_TIME_PATTERN.test(value));

// Audit timestamps: ISO-8601 UTC with a trailing Z.
const utc = define((value) => typeof value === 'string' && UTC_PATTERN.test(value) && !Number.isNaN(Date.parse(value)));

/**
 * Validates an id taken from a URL or a request body.
 *
 * @param {unknown} value
 * @param {string} [name]
 * @returns {string} the lower-cased UUID
 */
const parseId = (value, name = 'id') => {
	if (!isUuid(value)) {
		throw badRequest('INVALID_ID', `Invalid ${name}.`);
	}
	return value.toLowerCase();
};

export { uuid, text, integer, boolean, rate, date, localDateTime, utc, parseId };
