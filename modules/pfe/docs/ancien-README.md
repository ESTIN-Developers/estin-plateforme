# Gestion des PFE · ESTIN

Web platform that runs the final-year project (PFE) process end to end: teachers propose subjects, the scolarité validates them, students apply, supervisors pick their students, the dossier fills up (authorization, final thesis, plagiarism report), defenses are scheduled without conflicts, and the jury report closes and archives the dossier.

The repository also holds, in `design-system/`, the **Sceau** design system (`index.html`), the visual identity (`identite.html`, `logos/`) and the clickable prototype (`prototype/`) the application is built from.

- Prototype: https://pfe-estin.vercel.app/prototype
- Conception: https://pfe-estin.vercel.app/conception
- Visual identity: https://pfe-estin.vercel.app/identite

| Part | Stack | Folder |
|---|---|---|
| API | NestJS 12 (ESM), Prisma 7, PostgreSQL, Vitest | `apps/api` |
| Web | Next.js 16 (App Router, Server Actions), React 19 | `apps/web` |
| Design system and prototype | Static HTML, CSS, JS | `design-system/` |

## Repository layout

```
apps/api/        NestJS API (Prisma schema, migrations, seed, tests)
apps/web/        Next.js application
conception/      Use case and sequence diagrams, data models, final SQL tables (generated)
deploy/          Production stack for one server with Docker (compose, Caddy, guide)
design-system/   Sceau design system, visual identity, logos and the clickable prototype
```

To browse the design system and the prototype: `python3 -m http.server 8765 --directory design-system`, then open http://localhost:8765 (design system), http://localhost:8765/identite.html and http://localhost:8765/prototype/index.html.

The conception page (`conception/index.html`) gathers the use case diagrams, the login sequences, the conceptual and logical data models, the final SQL tables (`conception/sql/schema.sql`) and the data dictionary. It links to the design system's logos, so serve it from the repository root: `python3 -m http.server 8766`, then open http://localhost:8766/conception/. `conception/outils/generer.sh` regenerates it after a migration (see `conception/AGENTS.md`).

## Getting started

Requirements: Node.js 22.12 or later, npm 10 or later, and Docker (or any PostgreSQL 16+).

> Debian and Kali ship npm 9.2, which crashes on workspaces (`Cannot read properties of null (reading 'edgesOut')`). Use the npm bundled with the official Node.js builds, or run installs with `npx npm@11 install`.

```bash
npm install
```

```bash
npm run db:up
```

```bash
cp apps/api/.env.example apps/api/.env && cp apps/web/.env.example apps/web/.env.local
```

```bash
npm run db:migrate
```

```bash
npm run db:seed
```

```bash
npm run dev
```

- Web: http://localhost:3000
- API: http://localhost:4000/api/v1 (OpenAPI documentation at http://localhost:4000/api/docs outside production)

### Demo accounts

The seed recreates the prototype's campaign data (same teachers, students and subjects), dated around today so that every stage is visible at once: proposals still open, applications open, complete and incomplete dossiers, past and upcoming defenses. All demo accounts share the password `Pfe-2026-demo`. They exist for local demonstration only.

| Profile | Account | What to try |
|---|---|---|
| Scolarité | `f.mansouri@estin.dz` | Review subjects, assignment report and exports, schedule Imene Rahmani's defense, archive Rania Saadi's dossier |
| Teacher | `k.benali@estin.dz` | Accept Omar Belkacem or Lina Bouzid, deposit Nadia Lounis's authorization, deposit the report for Yacine Mebarki's defense, fix subject 063 |
| Student, assigned | `a.cherif@estin.dz` | Deposit the missing plagiarism report |
| Student, not assigned | `o.belkacem@estin.dz` | Browse the catalogue, apply, withdraw |

`s.hamidi@estin.dz` has never logged in: use « Mot de passe oublié » to set a password (in development the email is printed in the API log).

To start over from an empty database: `npm run db:reset -w apps/api` (asks Prisma to drop the schema, then reseeds).

## The process and its rules

1. **Subjects.** A teacher proposes between the campaign's minimum and maximum number of subjects, as drafts or submitted before the proposal deadline. The scolarité validates, requests changes (with a resubmission deadline) or refuses with a reason. Only validated subjects are published, from the publication date.
2. **Applications.** Between opening and closing dates, a student applies to at most N subjects (3 by default), confirms special conditions, and may withdraw while applications are open. No application once assigned, on a closed or full subject, or twice to the same subject.
3. **Assignment.** Accepting an application assigns the student (one assignment per student, enforced in the database), withdraws their other pending applications, and when the subject becomes full, closes it and refuses the remaining ones. The scolarité can cancel an assignment as long as no document is deposited.
4. **Dossier.** The supervisor deposits the defense authorization (with an attestation); the student then deposits the final thesis and the plagiarism report. PDF only (checked by content), size limits from the campaign, scanned for viruses before storage when clamd is configured, every replacement kept as a version, replacement closed once the defense is scheduled.
5. **Defense.** The scolarité schedules a complete dossier in an open time slot, a free and available room, with a president and an examiner authorized to sit on juries, the supervisor as third member. Room, jury members and student are checked for overlaps live, and again inside a locked transaction on confirmation. Defenses can be moved or cancelled until the report is deposited.
6. **Report and archive.** After the defense, the jury president or the scolarité deposits the report with the decision and grade; the scolarité then archives the dossier, which freezes every document.

Every decision, deposit, schedule change and refused access is written to an append-only journal (a database trigger rejects updates and deletes). Notifications appear in « Avis »; when `SMTP_URL` is set, the events the scolarité chooses in « Paramètres › Courriel » are also emailed (by default the same ones as before: decisions, defenses, reminders), with the sender name and reply-to address set there, and a test email to check the server. Accounts lock for 15 minutes after 5 failed logins; sessions expire after 30 minutes of inactivity. When Google is configured, « Se connecter avec Google » signs in existing accounts of the school's Google Workspace (`estin.dz`) and lifts a lock; it never creates an account.

## Languages

The platform speaks French and English. French is the default and the source text; English is chosen in the header menu of every page: signed in, the user's name opens a menu with the profile, the language and « Se déconnecter »; before signing in, the menu holds the language only. The choice stays at the same address (no language prefix in URLs) and is remembered:

- in the browser, by the `pfe_langue` cookie (one year), read by the web server to render pages, `<html lang>` and page titles;
- in the account (`users.langue`, set through `PUT /api/v1/auth/moi/langue` when a signed-in user switches). Notices and emails are written in the recipient's language: notices are stored with their template and rendered in the reader's language, emails in the language of the account. On sign-in, a choice made in the browser wins and is saved to the account; without one, the account's language applies.

The API writes its error messages (field errors included), notices and the texts it returns in the request's language: the `pfe_langue` cookie when the browser calls it through `/api`, otherwise `Accept-Language`, which the web app sends. Dates and numbers follow the language (fr-FR or en-GB, British English) in `APP_TIMEZONE`.

Left in French on purpose: what people type (subject content, messages, reasons, names, rooms, fields of study), the journal (it is the school's audit record; in English the page says so and only its headings and role labels are translated) and its CSV export, the Excel and PDF exports, and stored system texts such as an automatic withdrawal reason or the last SMTP error.

To add or change a text, write the French in `t('…')` and its English in the dictionary: `apps/web/lib/i18n/en/*.ts` for the web app, `apps/api/src/common/i18n/en.ts` for the API, `design-system/prototype/js/en.js` for the prototype. In the web app and the API a French text without an English entry does not compile.

## Checks

```bash
npm run typecheck
```

```bash
npm run lint
```

```bash
npm test
```

```bash
npm run test:e2e
```

```bash
npm run test:ui
```

The end-to-end suite runs the full process against PostgreSQL (`DATABASE_URL_TEST`, default `postgresql://pfe:pfe@localhost:5432/pfe_test`); each file empties that database and reloads the demo seed. GitHub Actions (`.github/workflows/ci.yml`) runs types, lint, formatting, unit and end-to-end tests, migrations and seed on an empty database, and both production builds.

### Browser tests

`npm run test:ui` runs the Playwright suite of `apps/web/e2e` in Chromium. It builds both apps, applies the migrations and starts them in production mode on their own ports (API 4100, web 3100), against their own database `DATABASE_URL_UI` (default `postgresql://pfe:pfe@localhost:5432/pfe_ui`) and a temporary storage folder. Each spec file empties that database and reloads the demo seed, like the API end-to-end tests. It covers:

- the main flow of each role: login errors and lockout, access denied, catalogue search, application and withdrawal, document upload with progress and the PDF-only refusal, accepting an application, the defense authorization, subject review, scheduling with live conflict checks, exports and the journal (`connexion`, `etudiant`, `enseignant`, `scolarite`);
- accessibility: axe (WCAG 2.2 AA and best practices) on every page of every profile, failing on serious or critical violations, plus the keyboard path to the content (`accessibilite`);
- small screens: every page at 375 and 768 px wide must fit without horizontal scrolling, with axe again at 375 px (`ecrans`);
- English: the header menu (keyboard, Escape, click outside, axe while open) and the language switch in it (same address, focus back on the menu, remembered by the cookie and the account), API errors and notices in English, the account's language applied at sign-in, and every page in English with axe at 1280 and 375 px and no overflow at 375 px (`anglais`).

Before the first run, create the database (here in the docker compose PostgreSQL) and install the browser:

```bash
docker compose exec db createdb -U pfe pfe_ui
```

```bash
npx playwright install --with-deps chromium
```

`UI_SANS_BUILD=1 npm run test:ui` reuses the existing builds. Outside CI, servers already listening on 3100 and 4100 are reused. A failed test keeps its trace in `apps/web/test-results` (`npx playwright show-trace <file>`). The suite leaves a build of `apps/web` whose `/api` rewrite points to port 4100: run `npm run build` again before serving the web app outside the tests.

## Deployment

`deploy/` runs the platform on one server with Docker: PostgreSQL, the API, the web app, ClamAV and Caddy for HTTPS, with images built from `apps/api/Dockerfile` and `apps/web/Dockerfile`. [deploy/README.md](deploy/README.md) covers server sizing, first install, domain and HTTPS, upgrades with migrations, backups, logs, checks and hosting options.

The static pages deploy separately to Vercel, from the repository root: `vercel deploy --prod`. `.vercelignore` uploads only `design-system/` and `conception/` (no application code), and `vercel.json` adds short addresses: `/` (design system), `/prototype`, `/identite` and `/conception/`.

## Configuration

API (`apps/api/.env`, validated at startup):

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection |
| `WEB_ORIGIN` | Web app URL, used in emails and CORS |
| `TRUST_PROXY` | Proxies whose `X-Forwarded-For` the API trusts to find the client address (rate limits): `loopback` by default, when the web server runs on the same machine; `loopback, uniquelocal` in the Docker stack |
| `STORAGE_DIR` | Where deposited files are stored (outside any web root; back it up with the database) |
| `APP_TIMEZONE` | Time zone for deadlines and time slots (`Africa/Algiers`) |
| `SESSION_IDLE_MINUTES` | Inactivity timeout |
| `SMTP_URL`, `MAIL_FROM` | Outgoing email server and sending address (for example `smtps://pfe%40estin.dz:APP_PASSWORD@smtp.gmail.com:465`); without `SMTP_URL`, emails are logged. The sender name, reply-to address and which events send an email are set in « Paramètres › Courriel » |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional, set both or neither. Turn on « Se connecter avec Google »; without them the button is hidden |
| `GOOGLE_REDIRECT_URL` | Optional. Callback registered at Google, default `WEB_ORIGIN` + `/connexion/google/retour` |
| `CLAMAV_HOST`, `CLAMAV_PORT` | Optional. clamd that scans every uploaded file (dossier pieces, defense report, CSV imports) before it is stored or read, port `3310` by default. Unset: no scanning, logged once at startup. Set but clamd unreachable, too slow or in error: the upload is refused with 503 and nothing is stored |
| `CLAMAV_TIMEOUT_MS` | Longest wait for one scan, connection included (`30000`) |

To turn on Google sign-in: in the Google Cloud console of the `estin.dz` Workspace, configure the OAuth consent screen as **Internal**, create an OAuth client of type **Web application**, add the callback (for example `https://pfe.estin.dz/connexion/google/retour`, or `http://localhost:3000/connexion/google/retour` in development) to its authorized redirect URIs, and copy its ID and secret. The API asks only for the `openid email` scopes, uses PKCE, `state` and `nonce`, and accepts an ID token only when it carries `hd = estin.dz`, an @estin.dz address and `email_verified`.

To turn on virus scanning in development: `docker compose up -d clamav` (the first start downloads the signatures, which takes a few minutes; clamd needs about 1.5 GB of memory), then set `CLAMAV_HOST=localhost` in `apps/api/.env`. The API streams each file to clamd (`INSTREAM`). An infected file is refused with 422 `FICHIER.INFECTE`: the message next to the file input names the file and the detected signature, and the refusal is written to the journal with its author. When scanning is configured, `GET /api/v1/sante/pret` adds `antivirus: ok` or `antivirus: indisponible` (with `etat: degrade`; the API stays ready, only uploads are refused). clamd's `StreamMaxLength` must be at least the campaign's largest size limit, otherwise larger files are refused with 503. To try it with a real clamd, import the EICAR test file as a student list (« Paramètres », « Comptes »): CSV imports have no format check before the scan.

Web (`apps/web/.env.local`): `API_URL` (where the Next.js server reaches the API, also used by the `/api` rewrite, which takes its value at build time) and `APP_TIMEZONE`.

In production: serve the web app over HTTPS (the session cookie is `Secure` when `NODE_ENV=production`), run `npm run db:deploy -w apps/api` before starting the API, keep the API reachable only from the web server, run clamd and set `CLAMAV_HOST` so that uploads are scanned, and back up `STORAGE_DIR` with the database.
