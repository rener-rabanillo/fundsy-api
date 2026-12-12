// Pure input checks shared by services. Each returns a boolean and accepts any value (non-strings fail).

const isString = (value) => typeof value === 'string';

/** A non-blank name of at most 50 characters. */
const checkName = (name) => isString(name) && name.trim().length > 0 && name.trim().length <= 50;

const checkEmail = (email) => isString(email) && email.length <= 254 && /^([a-zA-Z0-9._%+-]+)@([a-zA-Z0-9.-]+)\.([a-zA-Z]{2,})$/.test(email.trim());

/**
 * At least 8 characters with a lower-case letter, an upper-case letter, a digit and a symbol. At most 72 characters:
 * bcrypt ignores everything after the 72nd byte.
 */
const checkPassword = (password) =>
	isString(password) && password.length <= 72 && /^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[!@#$%^&*_\-+=:;"'.,<>?()[\]{}|/\\])[a-zA-Z0-9!@#$%^&*_\-+=:;"'.,<>?()[\]{}|/\\]{8,}$/.test(password);

/** For sign-in: any non-empty string (the strength rules apply when a password is set, not when it's checked). */
const checkPasswordPresent = (password) => isString(password) && password.length > 0 && password.length <= 72;

/** Emails are stored and looked up trimmed and lower-cased. */
const normalizeEmail = (email) => email.trim().toLowerCase();

export { checkName, checkEmail, checkPassword, checkPasswordPresent, normalizeEmail };
