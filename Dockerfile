# Fundsy API: Node.js 24 + Python 3 with NumPy for the risk engine (engine/risk_simulation.py).
# Debian trixie ships Python 3.13, which the pinned NumPy has wheels for.

# --- Node dependencies (production only) ---
FROM node:24-trixie-slim AS node-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# --- Python virtual environment for the risk engine ---
FROM node:24-trixie-slim AS python-deps
RUN apt-get update \
	&& apt-get install -y --no-install-recommends python3 python3-venv \
	&& rm -rf /var/lib/apt/lists/*
COPY engine/requirements.txt /tmp/requirements.txt
RUN python3 -m venv /opt/venv \
	&& /opt/venv/bin/pip install --no-cache-dir -r /tmp/requirements.txt

# --- Runtime ---
FROM node:24-trixie-slim
RUN apt-get update \
	&& apt-get install -y --no-install-recommends python3 tini \
	&& rm -rf /var/lib/apt/lists/*

# The venv comes first on PATH, so even the default `python3` (used when PYTHON_BIN is unset or set to an empty value
# on the platform, e.g. copied from .env.example) is the interpreter that has NumPy.
ENV NODE_ENV=production \
	HOST=0.0.0.0 \
	PORT=10000 \
	PATH=/opt/venv/bin:$PATH \
	PYTHON_BIN=/opt/venv/bin/python \
	PYTHONDONTWRITEBYTECODE=1

WORKDIR /app
COPY --from=python-deps /opt/venv /opt/venv
# Fail the build, not the first risk analysis, if the risk engine's Python can't load NumPy.
RUN python3 -c "import numpy"
COPY --from=node-deps /app/node_modules ./node_modules
COPY package.json package-lock.json app.js ./
COPY src ./src
COPY database ./database
COPY engine/risk_simulation.py ./engine/

# The base image's unprivileged user.
USER node
EXPOSE 10000

# tini forwards SIGTERM (Render's shutdown signal) and reaps the spawned Python processes.
ENTRYPOINT ["/usr/bin/tini", "--"]
# Environment comes from the platform (Render), not from a .env file, so the npm scripts are not used here.
CMD ["node", "app.js"]
