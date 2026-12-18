<!-- DOX framework: hierarchy of AGENTS.md work contracts. Nearest file controls local details; no child may weaken a parent. -->
# Sceau · design system, visual identity and prototype

## Core contract
- `index.html` is the design system reference (tokens, components, the two "moments": kraft folder and notice board). Change tokens there first, then mirror in `tailwind/`, `prototype/app.css` and `../apps/web/app/globals.css`.
- `identite.html` is the visual identity (logo versions, brand colors, clear space, minimum sizes, misuse, applications). Logo files live in `logos/`.
- `logos/*.svg` are generated (smoothed trace, ESTIN E, vector tagline). Use the shipped versions; on a dark background use the `-inverse` file, never recolor by hand. `logos/sources/` holds the raster drafts they were traced from; nothing links to them.
- `prototype/` is a static, clickable prototype of every screen in every state. No build step, no backend, mock data only. A screen changes here first, then in `../apps/web`.

## Read before editing
- `index.html` (rules: one ink accent, status = word first, tag only when someone must act, 4px grid, radii 2/4 only).
- `prototype/js/core.js` (router, `page()` API, shared components, state bar).

## Structure
- `prototype/index.html` loads `app.css` and `js/*.js` with a `?v=N` cache key: bump it after editing assets. Scripts resolve paths from the page, so logos are `../logos/...`.
- `prototype/js/i18n.js` languages: French is the source text and the default, English the second language. `t('Texte français', { cle })` returns the text in the chosen language, `tp(n, 'singulier', 'pluriel')` picks the plural form; `jour`, `jourCourt`, `jourSemaine`, `heure`, `nombre`, `pourcent`, `mo` format with Intl (fr-FR or en-GB) in Africa/Algiers. The language is chosen in the header menu (`details.compte`: the user's name opens the language choice and « Se déconnecter »; before sign-in it shows the language only), stored in localStorage `pfe-langue`, and sets `<html lang>`. The menu is a native disclosure: Escape or a click outside closes it, focus returns to its button.
- `prototype/js/en.js` the English texts, keyed by the French text. A missing key stays in French and logs « Traduction manquante » in the console.
- `prototype/js/data.js` mock campaign 2025-2026. Keep it consistent: no teacher in two juries at once, no soutenance without a complete dossier.
- `prototype/js/pages-*.js` one file per role (commun, etudiant, enseignant, admin). Each `page({ path, role, nav, title, states, head, loading, fail, body })`; first state is the default; `chargement` and `echec` use `loading`/`fail` automatically.
- Run: `python3 -m http.server 8765 --directory design-system` from the repository root, open `/` (design system), `/identite.html` or `/prototype/index.html`.

## Update after editing
- New screen: register with `page()`, list all its states, give it an `example` path if it has params.
- All data goes through `esc()` before entering HTML, including values passed to `t()`.
- Every UI string goes through `t()` with a literal French string, and its English goes in `js/en.js`. Page titles and state names stay as French literals in `page()`: core translates them when it renders. Dates and numbers go through the I18N formatters, never written into a sentence.
- What people typed stays as typed in both languages: subject fields, messages, reasons, names, rooms, domains. The journal stays in French (it is the audit record); its column headings and filters are translated.
- Check both languages after a change: every screen and state, with the console open for « Traduction manquante ».
- Logos regenerated: recopy `pfe-logo.svg`, `pfe-logo-court-inverse.svg` to `../apps/web/public/logos/` and `pfe-icone.svg` to `../apps/web/app/icon.svg`.
