FROM node:26.15.1-slim AS base
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends curl openssl \
  && rm -rf /var/lib/apt/lists/*

FROM debian:trixie-slim AS runtime-base
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl libatomic1 libstdc++6 openssl \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd --gid 1000 node \
  && useradd --uid 1000 --gid node --shell /bin/bash --create-home node
COPY --from=base /usr/local/bin/node /usr/local/bin/node

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm install --no-audit --no-fund --legacy-peer-deps

FROM base AS build
ENV NEXT_TELEMETRY_DISABLED=1
ENV DATABASE_URL="postgresql://build:build@localhost:5432/build"
ENV AUTH_SECRET="build-time-placeholder-auth-secret-000000"
ENV APP_ENCRYPTION_KEY="build-time-placeholder-encryption-key-000"
ARG GIT_COMMIT=""
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate
RUN npm run build
RUN node -e "const { execSync } = require('child_process'); const fs = require('fs'); const commit = (process.env.GIT_COMMIT || '').trim().slice(0, 7) || (() => { try { return execSync('git rev-parse --short HEAD', { encoding: 'utf8', timeout: 3000 }).trim().slice(0, 7); } catch { return 'unknown'; } })(); fs.writeFileSync('.next/build-info.json', JSON.stringify({ version: '1.9.3-rc.1', commit, buildTime: new Date().toISOString() }));"

FROM base AS prod-deps
WORKDIR /app
COPY --from=deps /app/package.json ./package.json
COPY --from=deps /app/package-lock.json ./package-lock.json
COPY --from=deps /app/node_modules ./node_modules
RUN npm prune --production --legacy-peer-deps

FROM runtime-base AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/public ./public
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/.next/build-info.json ./.next/build-info.json
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/prisma.config.ts ./prisma.config.ts
COPY --from=build /app/tsconfig.json ./tsconfig.json
COPY --from=build /app/lib ./lib
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=prod-deps /app/package.json ./package.json
RUN mkdir -p /app/.storage/evidence /app/data/uploads && chown -R node:node /app/.storage /app/data
EXPOSE 3000
USER node
# Run the local Prisma CLI directly; package managers are absent from the runtime image.
# Fail startup if migrations or the idempotent seed fail, and exec node so it
# receives SIGTERM directly as PID 1 for graceful shutdown.
CMD ["sh", "-c", "node node_modules/prisma/build/index.js migrate deploy && ( [ \"$SKIP_SEED\" = true ] && echo 'Seed skipped (SKIP_SEED=true).' || node node_modules/prisma/build/index.js db seed ) && echo 'Starting server...' && exec node server.js"]
