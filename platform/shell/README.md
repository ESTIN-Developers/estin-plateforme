# P3 — Coque et DevOps

Charte de l'équipe. L'équipe la tient à jour elle-même.

## Mission

Qu'une équipe métier puisse **cloner un gabarit, le brancher dans la coque et le voir sur staging**
le jour même. P3 est aussi la gardienne de la Definition of Done : tout ce qui peut être vérifié
automatiquement l'est dans la CI.

## Périmètre exclusif

`platform/shell/` : application hôte (menu, mise en page, navigation entre modules), design system,
gabarit de module, pipeline CI/CD, environnements (dont staging). Clients : toutes les équipes.
P3 est aussi responsable de la structure du monorepo, de la configuration racine (`package.json`,
`pnpm-workspace.yaml`, `nx.json`, `tsconfig.base.json`) et de `.github/`.

## Livrables du Sprint 0

- [x] Structure du monorepo documentée (conventions de dossiers, nommage des modules) — [conventions-monorepo.md](docs/conventions-monorepo.md)
- [x] Schéma JSON du format d'erreur commun `{ code, message, detail }` — [errors/](errors/README.md)
- [x] Guide d'intégration d'un module (README pas à pas) — [guide-integration-module.md](docs/guide-integration-module.md)
- [x] Spécification des premiers composants du design system : boutons, formulaires, tableaux, mise en page — [ui/](ui/README.md)
- [x] Espace de travail pnpm + Nx à la racine, avec `enforce-module-boundaries` — [frontieres-nx.md](docs/frontieres-nx.md)
- [x] Coque Next.js et application NestJS hôtes (guard global « fermé par défaut ») — guard **provisoire** jusqu'à `@estin/identity-auth` (P1)
- [x] Gabarit de module (frontend et backend) avec exemple « Hello module » — [template/](template/module/), [modules/hello](../../modules/hello/)
- [x] Pipeline CI minimal : lint, tests, build à chaque PR (GitHub Actions) — `.github/workflows/ci.yml` (pas encore exécuté sur GitHub)
- [x] `docker-compose` de développement (PostgreSQL, Keycloak, Caddy) — [infra/](infra/README.md) (configuration validée, pas encore démarrée)

Notes de version : [docs/notes-de-version.md](docs/notes-de-version.md).

## Organisation du dossier

| Dossier | Paquet | Contenu |
|---|---|---|
| `api/` | `@estin/shell-api` | Application NestJS hôte : `/api/v1`, registre des modules (`src/modules.ts`) |
| `web/` | `@estin/shell-web` | Coque Next.js (App Router) : portail public `/` aux couleurs de l'ESTIN, mise en page, menu, pages des modules sous `/<module>` |
| `nest/` | `@estin/shell-nest` | Socle backend : `configureApp`, filtre d'erreurs, `ApiException`, `X-Request-Id`, emplacement du guard, `createModuleTestApp` |
| `errors/` | `@estin/shell-errors` | Format d'erreur commun : JSON Schema, catalogue, exemples, types |
| `ui/` | `@estin/shell-ui` | Design system, contrat `defineModule`, client d'API |
| `template/module/` | — | Gabarit copié par `pnpm module:creer` (hors espace de travail) |
| `tools/` | — | `creer-module.mjs` et son test |
| `infra/` | — | Docker Compose de développement, Caddyfile |
| `docs/` | — | Conventions, frontières, guide d'intégration, notes de version |

## Commandes

```bash
pnpm install
pnpm verifier                       # nx run-many -t lint test build
pnpm dev                            # coque :3000 + API :3333
pnpm module:creer <id> "<Libellé>"  # nouveau module
pnpm test:gabarit                   # vérifie le gabarit
pnpm graphe                         # graphe des projets Nx
```

## Interfaces

- **Fournit** : gabarit, CI, guide d'intégration, design system, format d'erreur (à toutes les équipes).
- **Attend** : `@estin/identity-auth` branchable (P1) ; `@estin/core-data-contracts` et chemin stable
  du contrat du référentiel (P2). Détail et statuts dans
  [docs/coordination/interfaces.md](../../docs/coordination/interfaces.md).

## Prochaines étapes (Sprint 1)

- Brancher `@estin/identity-auth` dans `ShellAuthModule` dès sa livraison ; retirer les décorateurs provisoires.
- Connexion dans la coque (client `estin-shell`, PKCE) ; jeton ajouté par le client d'API.
- Staging : images de la coque et de l'API, déploiement depuis `main`.
- CI : signalement des `@Public()` ajoutés (demande P1), migrations Prisma sur base vide, Playwright.
- Design system : liste déroulante, case à cocher, zone de texte, pagination des tableaux.

## Autonomie

L'équipe décide seule de tout ce qui reste dans son dossier. Ce qui change le travail d'une autre
équipe passe par `interfaces.md` ; un choix structurant passe par un ADR `Proposé`.
Voir [orchestration.md](../../docs/coordination/orchestration.md).
