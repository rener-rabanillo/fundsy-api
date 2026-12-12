import env from '../config/env.js';
import { HttpError } from '../utils/http.error.js';

// The DeepSeek chat completions API (OpenAI-compatible: POST {baseUrl}/chat/completions, Bearer key), called with
// Node's built-in fetch. Two modes:
// - completeJson: JSON mode (`response_format: { type: 'json_object' }`), one JSON object per answer, for endpoints
//   that extract or classify. DeepSeek requires the word "json" and an example of the expected object in the prompt.
// - completeChat: a plain-text reply to a conversation, for the Fundsy assistant chat.
//
// Privacy: never log prompts, answers or the request body (they hold financial data). Log statuses and finish
// reasons only.

/** Statuses worth one more try: rate limited, server error, overloaded. */
const RETRYABLE_STATUSES = new Set([429, 500, 503]);
const MAX_ATTEMPTS = 2;
const RETRY_DELAY_MS = 500;

/** 503: no key configured, DeepSeek unreachable, out of balance, or refusing the request. */
const unavailable = (message = 'The AI service is not available right now.') => new HttpError(503, 'AI_UNAVAILABLE', message);

/** 502: DeepSeek answered, but not with a usable answer (blank, cut off, filtered or not JSON). */
const badResponse = () => new HttpError(502, 'AI_BAD_RESPONSE', 'The AI service returned an unusable answer.');

const isConfigured = () => Boolean(env.deepseek.apiKey);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Parses a JSON-mode answer. Returns null for anything but a JSON object.
 *
 * @param {unknown} content
 */
const parseObject = (content) => {
	if (typeof content !== 'string' || content.trim() === '') {
		return null;
	}
	try {
		const value = JSON.parse(content);
		return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null;
	} catch {
		return null;
	}
};

/**
 * Sends one chat completion request and returns the answer `readAnswer` makes of the first choice, with the tokens
 * DeepSeek billed (`usage.total_tokens`, prompt + completion, summed over every attempt). A network failure, a
 * 429/500/503 or an unusable answer that is worth repeating (`readAnswer` returned null with finish reason `stop`,
 * e.g. JSON mode's blank answers) is retried once. A thrown error carries the tokens already billed in `tokensUsed`,
 * so a metered feature can still count them.
 *
 * @template T
 * @param {object} request the request body, without `model` and `stream`
 * @param {(content: unknown, finishReason: string | undefined) => T | null} readAnswer
 * @returns {Promise<{ answer: T, tokens: number }>}
 */
const complete = async (request, readAnswer) => {
	if (!isConfigured()) {
		throw unavailable('The AI service is not configured.');
	}
	const { apiKey, baseUrl, model, timeoutMs } = env.deepseek;
	const body = JSON.stringify({ model, ...request, stream: false });
	let tokens = 0;
	const failure = (error) => Object.assign(error, { tokensUsed: tokens });

	for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
		const last = attempt === MAX_ATTEMPTS;
		let response;
		try {
			response = await fetch(`${baseUrl}/chat/completions`, {
				method: 'POST',
				headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
				body,
				signal: AbortSignal.timeout(timeoutMs)
			});
		} catch (error) {
			console.error('DeepSeek request failed:', error.name);
			if (last) {
				throw failure(unavailable());
			}
			await wait(RETRY_DELAY_MS);
			continue;
		}

		if (!response.ok) {
			// 401 (bad key) and 402 (no balance) are configuration problems; 400/422 mean this request is wrong.
			console.error('DeepSeek answered', response.status);
			if (!last && RETRYABLE_STATUSES.has(response.status)) {
				await wait(RETRY_DELAY_MS);
				continue;
			}
			throw failure(unavailable());
		}

		const completion = await response.json().catch(() => null);
		const billed = completion?.usage?.total_tokens;
		if (Number.isInteger(billed) && billed > 0) {
			tokens += billed;
		}
		const choice = completion?.choices?.[0];
		const answer = readAnswer(choice?.message?.content, choice?.finish_reason);
		if (answer !== null) {
			return { answer, tokens };
		}
		console.error('DeepSeek answer unusable, finish reason:', choice?.finish_reason ?? 'none');
		// A cut-off or filtered answer would come back the same way; only a blank one is worth another try.
		if (last || (choice?.finish_reason !== 'stop' && choice?.finish_reason !== undefined)) {
			break;
		}
	}
	throw failure(badResponse());
};

/**
 * Sends a system prompt and a user message, and returns the model's answer as a JSON object. Thinking is off and the
 * temperature 0: the JSON endpoints extract and classify, so fast, repeatable answers matter more than reasoning.
 *
 * Throws 503 `AI_UNAVAILABLE` or 502 `AI_BAD_RESPONSE`.
 *
 * @param {object} options
 * @param {string} options.system instructions; must mention "json" and show the expected object
 * @param {string} options.user the data to work on
 * @param {number} [options.maxTokens] cap on the answer, so it can't be cut off mid-object yet stays cheap
 * @param {string} [options.userId] the Fundsy user id (a UUID, no personal data), so DeepSeek can trace abuse
 * @returns {Promise<Record<string, unknown>>}
 */
const completeJson = async ({ system, user, maxTokens = 1024, userId }) => {
	const { answer } = await complete(
		{
			messages: [
				{ role: 'system', content: system },
				{ role: 'user', content: user }
			],
			response_format: { type: 'json_object' },
			thinking: { type: 'disabled' },
			temperature: 0,
			max_tokens: maxTokens,
			...(userId ? { user_id: userId } : {})
		},
		(content, finishReason) => (finishReason === 'stop' ? parseObject(content) : null)
	);
	return answer;
};

/**
 * Continues a conversation and returns the assistant's reply as text, with the tokens DeepSeek billed for it. An
 * answer cut off by `maxTokens` is still returned (the user sees most of it); a blank or filtered one is not.
 *
 * Throws 503 `AI_UNAVAILABLE` or 502 `AI_BAD_RESPONSE`, with the tokens already billed in `error.tokensUsed`.
 *
 * @param {object} options
 * @param {string} options.system the assistant's instructions and context
 * @param {{ role: 'user' | 'assistant', content: string }[]} options.messages the conversation, oldest first, ending with the user
 * @param {number} [options.maxTokens]
 * @param {number} [options.temperature]
 * @param {string} [options.userId] the Fundsy user id (a UUID, no personal data), so DeepSeek can trace abuse
 * @returns {Promise<{ content: string, tokens: number }>}
 */
const completeChat = async ({ system, messages, maxTokens = 1024, temperature = 0.7, userId }) => {
	const { answer, tokens } = await complete(
		{
			messages: [{ role: 'system', content: system }, ...messages],
			thinking: { type: 'disabled' },
			temperature,
			max_tokens: maxTokens,
			...(userId ? { user_id: userId } : {})
		},
		(content, finishReason) => {
			if ((finishReason !== 'stop' && finishReason !== 'length') || typeof content !== 'string') {
				return null;
			}
			const text = content.trim();
			return text === '' ? null : text;
		}
	);
	return { content: answer, tokens };
};

export { completeJson, completeChat, isConfigured };
