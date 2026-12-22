# syntax=docker/dockerfile:1
# Image du service du référentiel @estin/core-data-api (NestJS + Prisma).
# Contexte de build : racine du dépôt.
#   docker build -f platform/core-data/api/Dockerfile -t estin-core-data-api:test .
#
# L'image embarque la CLI Prisma (même version que le verrou : 7.10.1) pour que le service
# one-shot `core-data-migrate` du Compose de staging exécute `prisma migrate deploy` avec la
# même image que le service, sans dépendance de développement dans le paquet déployé.

FROM node:24.15.0-bookworm-slim AS prisma-cli
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/prisma
RUN npm init -y >/dev/null 2>&1 \
    && npm install --no-audit --no-fund prisma@7.10.1

FROM node:24.15.0-bookworm-slim AS builder
ENV CI=true
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build \
    pnpm --filter @estin/core-data-api db:generate
RUN pnpm --filter @estin/core-data-api... build
RUN pnpm --filter @estin/core-data-api deploy --prod /prod/api \
    && rm -rf /prod/api/src /prod/api/test /prod/api/tsconfig*.json /prod/api/vitest.config.ts \
        /prod/api/Dockerfile /prod/api/Dockerfile.dockerignore

FROM node:24.15.0-bookworm-slim AS runner
ENV NODE_ENV=production \
    PORT=3333
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
COPY --from=prisma-cli /opt/prisma/node_modules /opt/prisma/node_modules
WORKDIR /app/platform/core-data/api
COPY --from=builder --chown=node:node /prod/api /app/platform/core-data/api
COPY --from=builder --chown=node:node /repo/platform/core-data/prisma /app/platform/core-data/prisma
COPY --from=builder --chown=node:node /repo/platform/core-data/prisma.config.ts /app/platform/core-data/prisma.config.ts
COPY --from=builder --chown=node:node /repo/platform/core-data/data /app/platform/core-data/data
# La CLI Prisma et `prisma/config` (importé par prisma.config.ts) doivent être résolvables.
RUN mkdir -p /app/platform/core-data/node_modules \
    && ln -s /opt/prisma/node_modules/prisma /app/platform/core-data/node_modules/prisma \
    && ln -s /opt/prisma/node_modules/prisma node_modules/prisma
USER node
EXPOSE 3333
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
    CMD node -e "fetch('http://127.0.0.1:3333/api/v1/core-data/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "--enable-source-maps", "dist/main.js"]
