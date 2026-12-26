# Image du service du r?f?rentiel (P2). Contexte de build : racine du d?p?t.
FROM node:24-alpine
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build pnpm --filter @estin/core-data-api db:generate
RUN pnpm --filter "@estin/core-data-api..." build
WORKDIR /repo/platform/core-data/api
ENV NODE_ENV=production PORT=3333
EXPOSE 3333
CMD ["node", "dist/main.js"]
