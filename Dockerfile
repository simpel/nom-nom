# syntax=docker/dockerfile:1
# Production image for apps/web and its worker (docker-compose.prod.yml runs it
# twice: `web` serves Next.js, `worker` runs the pg-boss jobs). Built in GitHub
# Actions (.github/workflows/release.yml), pushed to GHCR; the server never builds.

FROM node:24-bookworm-slim AS base
# Prisma's schema engine links against OpenSSL.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=1
RUN npm install -g pnpm@9.1.0
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm fetch
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --offline
RUN pnpm --filter @nom-nom/db db:generate
RUN pnpm --filter web exec next build
RUN pnpm --filter web build:worker
# Production node_modules for the worker bundle's external imports, and for
# the Prisma CLI that migrates and seeds.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
  pnpm --filter web deploy --prod /worker \
  && cp -r apps/web/dist /worker/dist
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
  pnpm --filter @nom-nom/db deploy --prod /migrate \
  && cp -r packages/db/generated /migrate/generated

FROM base AS runner
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public ./apps/web/public
COPY --from=build --chown=node:node /worker /worker
COPY --from=build --chown=node:node /migrate /migrate
COPY docker-entrypoint.sh /usr/local/bin/
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=90s --retries=5 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/api/health`).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "apps/web/server.js"]
