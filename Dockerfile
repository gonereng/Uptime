# syntax=docker/dockerfile:1
# One image for the web app, the worker and the migrations.
# Works with plain Docker Compose (docker-compose.yml) and Coolify (docker-compose.coolify.yml).

FROM node:22-bookworm-slim AS base
# ping for ping monitors; ca-certificates for HTTPS checks and SMTP; tini forwards signals
RUN apt-get update \
  && apt-get install -y --no-install-recommends iputils-ping ca-certificates tini \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

FROM deps AS build
COPY . .
RUN npm run build && npm prune --omit=dev && rm -rf .next/cache

FROM base AS runtime
ENV NODE_ENV=production PORT=3000
COPY --from=build --chown=node:node /app/package.json /app/next.config.ts /app/tsconfig.json /app/proxy.ts ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build --chown=node:node /app/app ./app
COPY --from=build --chown=node:node /app/components ./components
COPY --from=build --chown=node:node /app/lib ./lib
COPY --from=build --chown=node:node /app/worker ./worker
COPY --from=build --chown=node:node /app/scripts ./scripts
COPY --from=build --chown=node:node /app/migrations ./migrations
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
ENTRYPOINT ["/usr/bin/tini", "--"]
# "app" runs pending migrations, then the web app; the worker uses the command "worker"
CMD ["scripts/start.sh", "app"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 CMD ["node", "scripts/healthcheck.mjs", "app"]
