# syntax=docker/dockerfile:1
# Image de l'API hôte @estin/shell-api (NestJS). Contexte de build : racine du dépôt.
#   docker build -f platform/shell/api/Dockerfile -t estin-shell-api:test .

FROM node:24.15.0-bookworm-slim AS builder
ENV CI=true
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @estin/shell-api... build
RUN pnpm --filter @estin/shell-api deploy --prod /prod/api \
    && rm -rf /prod/api/src /prod/api/tsconfig*.json /prod/api/vitest.config.ts /prod/api/scripts \
        /prod/api/Dockerfile /prod/api/Dockerfile.dockerignore

FROM node:24.15.0-bookworm-slim AS runner
ENV NODE_ENV=production \
    PORT=3333
WORKDIR /app
COPY --from=builder --chown=node:node /prod/api /app
USER node
EXPOSE 3333
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
    CMD node -e "fetch('http://127.0.0.1:3333/api/v1/shell/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "--enable-source-maps", "dist/main.js"]
