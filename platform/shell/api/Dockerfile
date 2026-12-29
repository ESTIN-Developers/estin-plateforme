# syntax=docker/dockerfile:1
# Image de l'API hôte @estin/shell-api (NestJS). Contexte de build : racine du dépôt.
#   docker build -f platform/shell/api/Dockerfile -t estin-shell-api:test .
#
# L'image embarque la CLI Prisma (même version que le verrou : 7.10.1), comme celle du référentiel :
# les services one-shot `*-migrate` du Compose de staging y appliquent les migrations des modules.

FROM node:24.15.0-bookworm-slim AS prisma-cli
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/prisma
RUN npm init -y >/dev/null 2>&1 \
    && npm install --no-audit --no-fund prisma@7.10.1

FROM node:24.15.0-bookworm-slim AS builder
ENV CI=true
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @estin/shell-api... build
# --ignore-scripts : le `postinstall` des modules (`prisma generate`) a déjà tourné à l'installation et
# son résultat est compilé dans `dist` ; sans la CLI Prisma (dépendance de développement), il échouerait.
RUN pnpm --filter @estin/shell-api deploy --prod --ignore-scripts /prod/api \
    && rm -rf /prod/api/src /prod/api/tsconfig*.json /prod/api/vitest.config.ts /prod/api/scripts \
        /prod/api/Dockerfile /prod/api/Dockerfile.dockerignore

FROM node:24.15.0-bookworm-slim AS runner
ENV NODE_ENV=production \
    PORT=3333
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
COPY --from=prisma-cli /opt/prisma/node_modules /opt/prisma/node_modules
WORKDIR /app
COPY --from=builder --chown=node:node /prod/api /app
# `prisma/config`, importé par le prisma.config.ts des modules, doit être résolvable.
RUN ln -s /opt/prisma/node_modules/prisma node_modules/prisma \
    && install -d -o node -g node /data/pfe /data/pfe-stages /data/pfe-iris
USER node
EXPOSE 3333
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
    CMD node -e "fetch('http://127.0.0.1:3333/api/v1/shell/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "--enable-source-maps", "dist/main.js"]
