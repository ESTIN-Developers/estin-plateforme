# syntax=docker/dockerfile:1
# Image de la coque @estin/shell-web (Next.js). Contexte de build : racine du dépôt.
#   docker build -f platform/shell/web/Dockerfile -t estin-shell-web:test .

FROM node:24.15.0-bookworm-slim AS builder
ENV NEXT_TELEMETRY_DISABLED=1 \
    CI=true
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @estin/shell-web... build
RUN pnpm --filter @estin/shell-web deploy --prod /prod/web \
    && rm -rf /prod/web/.next/cache /prod/web/Dockerfile /prod/web/Dockerfile.dockerignore

FROM node:24.15.0-bookworm-slim AS runner
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000
WORKDIR /app
COPY --from=builder --chown=node:node /prod/web /app
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
    CMD node -e "fetch('http://127.0.0.1:3000/').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "node_modules/next/dist/bin/next", "start", "--port", "3000", "--hostname", "0.0.0.0"]
