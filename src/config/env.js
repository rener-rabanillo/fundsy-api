// Reads and checks the environment once, at startup, so a missing secret fails fast instead of on the first request.
const required = (name) => {
	const value = process.env[name];
	if (!value) {
		throw new Error(`Missing environment variable ${name} (see .env.example).`);
	}
	return value;
};

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

// Number of reverse proxies in front of the server, so req.ip is the client's address (rate limiting uses it).
// Leave empty when clients connect directly.
const parseTrustProxy = (value) => {
	if (!value) {
		return false;
	}
	return /^\d+$/.test(value) ? Number(value) : value;
};

const env = {
	nodeEnv,
	isProduction,
	host: process.env.HOST || '0.0.0.0',
	port: Number(process.env.PORT) || 3000,
	trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
	databaseUrl: required('DATABASE_URL'),
	// Signs access tokens and password-reset verification tokens (JWT, HS256), and keys the OTP hashes.
	// Refresh tokens are opaque and stored hashed in `sessions`, so they need no key.
	jwtSecretKey: required('JWT_SECRET_KEY'),
	// SMTP connection URL for nodemailer, e.g. smtps://user:password@smtp.example.com:465. Required in production;
	// in development, emails are printed to the console when it's empty.
	smtpUrl: isProduction ? required('SMTP_URL') : process.env.SMTP_URL || null,
	mailFrom: isProduction ? required('MAIL_FROM') : process.env.MAIL_FROM || 'Fundsy <no-reply@fundsy.local>',
	// DeepSeek, the LLM behind the AI endpoints (deepseek.service.js). Optional: without a key those endpoints
	// answer 503 AI_UNAVAILABLE and everything else works.
	deepseek: {
		apiKey: process.env.DEEPSEEK_API_KEY || null,
		baseUrl: (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, ''),
		model: process.env.DEEPSEEK_MODEL || 'deepseek-flash',
		timeoutMs: Number(process.env.DEEPSEEK_TIMEOUT_MS) || 30000
	},
	// Tokens (prompt + completion, as DeepSeek counts them) one user may spend on the assistant chat per 24-hour
	// window (chat.service.js). The window starts with the user's first message and resets 24 hours later.
	aiChatTokenLimit: Number.parseInt(process.env.AI_CHAT_TOKEN_LIMIT, 10) > 0 ? Number.parseInt(process.env.AI_CHAT_TOKEN_LIMIT, 10) : 10000,
	// The Monte Carlo risk engine (engine/risk_simulation.py), spawned per analysis. Needs Python 3 with NumPy
	// (engine/requirements.txt). Without it the risk analysis answers 503 RISK_ENGINE_UNAVAILABLE.
	riskEngine: {
		pythonBin: process.env.PYTHON_BIN || 'python3',
		timeoutMs: Number(process.env.RISK_ENGINE_TIMEOUT_MS) || 20000,
		maxConcurrent: Number(process.env.RISK_ENGINE_MAX_CONCURRENT) || 2
	}
};

export default env;
