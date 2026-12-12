import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import env from '../config/env.js';
import { HttpError } from '../utils/http.error.js';

// Runs the Monte Carlo engine (engine/risk_simulation.py) in a child process: one JSON object on stdin, one on stdout.
// No shell, a hard timeout, a cap on the output, and at most `maxConcurrent` runs at once (each uses a CPU core for
// about a second), with a short queue; past that the request is refused rather than piling up.
//
// Privacy: the input holds financial figures. Never log stdin, stdout or stderr; log exit codes and signals only.

const SCRIPT = fileURLToPath(new URL('../../engine/risk_simulation.py', import.meta.url));
const MAX_OUTPUT_BYTES = 4 * 1024 * 1024;
const MAX_QUEUE = 20;

const unavailable = () => new HttpError(503, 'RISK_ENGINE_UNAVAILABLE', 'The risk analysis is not available right now.');
const busy = () => new HttpError(503, 'RISK_ENGINE_BUSY', 'The risk analysis is busy. Try again in a moment.');

let running = 0;
const waiting = [];

const acquire = async () => {
	if (running < env.riskEngine.maxConcurrent) {
		running++;
		return;
	}
	if (waiting.length >= MAX_QUEUE) {
		throw busy();
	}
	await new Promise((resolve) => waiting.push(resolve));
};

const release = () => {
	const next = waiting.shift();
	if (next) {
		next(); // the slot passes straight to the next run
	} else {
		running--;
	}
};

/**
 * Spawns the engine once and resolves with its parsed output.
 *
 * @param {object} input
 * @returns {Promise<object>}
 */
const spawnEngine = (input) =>
	new Promise((resolve, reject) => {
		// -B: don't write .pyc files next to the script.
		const child = spawn(env.riskEngine.pythonBin, ['-B', SCRIPT], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
		const chunks = [];
		let size = 0;
		let settled = false;

		const finish = (error, value) => {
			if (settled) {
				return;
			}
			settled = true;
			clearTimeout(timer);
			if (error) {
				child.kill('SIGKILL');
				reject(error);
			} else {
				resolve(value);
			}
		};

		const timer = setTimeout(() => {
			console.error('Risk engine timed out');
			finish(unavailable());
		}, env.riskEngine.timeoutMs);

		child.on('error', (error) => {
			// ENOENT: Python is not installed or PYTHON_BIN is wrong.
			console.error('Risk engine could not start:', error.code ?? error.name);
			finish(unavailable());
		});
		child.stdout.on('data', (chunk) => {
			size += chunk.length;
			if (size > MAX_OUTPUT_BYTES) {
				console.error('Risk engine output too large');
				finish(unavailable());
				return;
			}
			chunks.push(chunk);
		});
		// Drained so a chatty stderr can't block the child; its text may contain figures, so it is not logged.
		child.stderr.on('data', () => {});
		child.on('close', (code, signal) => {
			if (code !== 0) {
				// 2 = the engine refused the input, which is a bug in the service that built it.
				console.error('Risk engine exited with', code ?? signal);
				finish(new HttpError(500, 'RISK_ENGINE_FAILED', 'The risk analysis failed.'));
				return;
			}
			try {
				finish(null, JSON.parse(Buffer.concat(chunks).toString('utf8')));
			} catch {
				console.error('Risk engine output is not JSON');
				finish(new HttpError(500, 'RISK_ENGINE_FAILED', 'The risk analysis failed.'));
			}
		});
		child.stdin.on('error', () => {}); // the child may exit before reading everything; 'close' reports it
		child.stdin.end(JSON.stringify(input));
	});

/**
 * Runs one simulation. Throws 503 `RISK_ENGINE_UNAVAILABLE` (no Python, timeout), 503 `RISK_ENGINE_BUSY` (queue
 * full) or 500 `RISK_ENGINE_FAILED`.
 *
 * @param {object} input the engine input (see engine/risk_simulation.py)
 */
const simulate = async (input) => {
	await acquire();
	try {
		return await spawnEngine(input);
	} finally {
		release();
	}
};

export { simulate };
