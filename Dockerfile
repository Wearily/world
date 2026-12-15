# The global island on Railway: one service that runs the world (server/index.ts) and serves the
# site (Vite's build). Saves go to Postgres when DATABASE_URL is set (docs/GLOBAL.md).

# ── build the site ──
FROM node:22-slim AS site
WORKDIR /app
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.ts tsconfig.json ./
COPY global global
COPY src src
# Railway passes the commit as a build arg: the page and the server must agree on the build
ARG RAILWAY_GIT_COMMIT_SHA
RUN npx vite build

# ── run ──
FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY scripts/ts-hook.mjs scripts/
COPY src/sim src/sim
COPY server server
COPY --from=site /app/dist dist
ENV NODE_ENV=production
CMD ["node", "--import", "./scripts/ts-hook.mjs", "server/index.ts"]
