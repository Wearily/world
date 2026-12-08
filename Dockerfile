# The global island server (server/index.ts) for Railway. Node runs the TypeScript directly.
FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY scripts/ts-hook.mjs scripts/
COPY src/sim src/sim
COPY server server
ENV NODE_ENV=production
CMD ["node", "--import", "./scripts/ts-hook.mjs", "server/index.ts"]
