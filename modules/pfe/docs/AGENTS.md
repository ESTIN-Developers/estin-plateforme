<!-- DOX framework: hierarchy of AGENTS.md work contracts. Nearest file controls local details; no child may weaken a parent. -->
# Gestion des PFE · ESTIN

## Layout
- `design-system/` Sceau design system, visual identity, logos and the clickable prototype. Static, no build.
- `apps/api/` NestJS + Prisma + PostgreSQL API. Business rules live only here.
- `apps/web/` Next.js application, built screen by screen from the prototype.
- `conception/` Conception page: use case and login sequence diagrams, conceptual and logical data models, final SQL tables and data dictionary, all generated from the code and a migrated database. Static, no build.
- `deploy/` Production stack on one server: `compose.yml` (PostgreSQL, API, web, ClamAV, Caddy), `Caddyfile`, `.env.example`, `README.md`. Each app's `Dockerfile` builds from the repository root (`.dockerignore` there).
- Root: npm workspaces (`package.json`), `docker-compose.yml` (PostgreSQL for development), `vercel.json` and `.vercelignore` (static pages on Vercel: only `design-system/` and `conception/` are uploaded), `.github/workflows/ci.yml`, `README.md` (setup, demo accounts, commands).

## Core contract
- One home per kind of file: design references and the prototype in `design-system/`, conception documents in `conception/`, runtime code in `apps/`. Nothing in `apps/` imports from `design-system/`; the web app keeps its own copies of the CSS tokens and logos (see the child contracts).
- Brand colors: `#0B3973` (bleu PFE) is the logo blue and the app header background (`--pfe-bleu`, secondary header text `#D6DCEC`); `#ED2027` (rouge ESTIN) stays in the logo and in the animated loading E (`loadE`). Inside pages the UI keeps the Sceau ink; brand red never appears in the interface, where red means error.
- A screen changes in the prototype first, then in `apps/web`.
- Two languages: French is the default and the source text, English the second language (British English, dates en-GB). Every UI string goes through `t('Texte français')` with its English in the dictionary of its part (`design-system/prototype/js/en.js`, `apps/web/lib/i18n/en/`, `apps/api/src/common/i18n/en.ts`), with the same wording in all three. What people type and the journal stay as recorded (README « Languages »).

## Style
- UI copy in both languages: sentence case, no exclamation marks, no trailing period on labels. English stays neutral where French uses the generic masculine (they, their).

## Application
- `npm run dev` starts both apps; `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e`, `npm run test:ui` (browser tests, see `apps/web/AGENTS.md`) are the checks.
- CI: `.github/workflows/ci.yml` (types, lint, format, unit and e2e tests on PostgreSQL, migrations and seed on an empty database, builds).

## Child DOX index
- `design-system/AGENTS.md` Design contract: tokens, identity and logos, prototype structure and how to run it.
- `apps/api/AGENTS.md` API contract: error shape, module ownership, transactions and locks, journal, files.
- `conception/AGENTS.md` Conception contract: what each diagram is generated from and how to regenerate.
- `apps/web/AGENTS.md` Web contract: server pages, server actions, session cookie, client boundaries.
