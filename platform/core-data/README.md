# P2 — Noyau de données

Charte de l'équipe. L'équipe la tient à jour elle-même.

## Mission

Être **l'unique source de vérité** des données de référence. Étudiants, enseignants et promotions
n'existent que dans le noyau ; aucun module ne les recopie, tous passent par l'API du noyau.

## Périmètre exclusif

`platform/core-data/` : référentiels partagés (étudiants, enseignants, départements, promotions,
années universitaires, salles), service de notifications (e-mail et in-app), service de fichiers.
Clients principaux : stages, PFE, scolarité, emploi du temps.

## Livrables du Sprint 0

- [x] Modèle des données de référence (diagramme de classes) — **en attente de validation du comité** :
  [docs/modele-donnees.md](docs/modele-donnees.md)
- [x] Contrat OpenAPI 3.1 du référentiel : lecture des étudiants, enseignants, promotions, salles (`/api/v1/core-data/…`) :
  [contracts/referentiel.openapi.yaml](contracts/referentiel.openapi.yaml) (brouillon publié, validé par Redocly)
- [x] Serveur de maquettes (mock) qui répond selon ce contrat : [mock/README.md](mock/README.md)
- [x] Jeu de données fictives réaliste — **aucune donnée réelle** (loi 18-07) : [data/](data/),
  convention d'identifiants dans [docs/conventions-identifiants.md](docs/conventions-identifiants.md)

Suite du Sprint 0 :

- [x] Alignement sur P1 : rôles (`department-head`), claims `person_id` / `roles` / `department_id`,
  départements `dep-0001`…, comptes de test proposés ; réponse sur les champs lisibles par un `teacher`
- [x] Format d'erreur commun de P3 (`platform/shell/errors/error.schema.json`) et codes de son catalogue
- [x] Paquet `@estin/core-data-contracts` (ESM, `scope:platform`, `scope:core-data`, `type:lib`) :
  types générés par `openapi-typescript`, cibles `build`, `lint` (ESLint + linter OpenAPI), `test`
- [x] Schéma Prisma préliminaire du schéma PostgreSQL `core_data` : [prisma/schema.prisma](prisma/schema.prisma)

## Organisation du dossier

| Chemin | Contenu |
|---|---|
| `contracts/source/` | Contrat OpenAPI **source** (à éditer) |
| `contracts/referentiel.openapi.yaml` | Contrat publié, **généré**, autonome (chemin stable, monté par le Docker Compose de P3) |
| `src/` | Point d'entrée du paquet ; `src/generated/` : types **générés** ; `src/__tests__/` : tests |
| `prisma/` | Schéma Prisma préliminaire (`core_data`) ; configuration dans `prisma.config.ts` |
| `data/` | Jeu de données fictives (JSON), **généré** : ne pas éditer à la main |
| `mock/` | Maquettes (Prism, serveur alimenté par les données) et jetons de test |
| `scripts/` | Génération du contrat publié et des types, linter du contrat, génération et vérification des données |
| `docs/` | Modèle de données, convention d'identifiants |
| `NOTES-DE-VERSION.md` | Notes de version et exemples d'utilisation pour les équipes métier |

Démarrage rapide : `node platform/core-data/mock/server.mjs`, puis
`curl -H "Authorization: Bearer dev" http://localhost:4011/api/v1/core-data/students`.

Commandes du paquet (depuis la racine, `pnpm --filter @estin/core-data-contracts <commande>`) :

| Commande | Effet |
|---|---|
| `generate` | Régénère le contrat publié et les types après une modification de `contracts/source/` |
| `lint` | ESLint + linter OpenAPI (Redocly, règles « recommended ») |
| `test` | Contrat et types à jour, données conformes aux schémas, maquette, schéma Prisma |
| `build` | Compile les types et constantes dans `dist/` |
| `data:generate` | Régénère le jeu de données (déterministe) |
| `mock`, `mock:data` | Maquettes Prism (4010) et « données » (4011) |

Décision structurante proposée : [ADR-0004 — Identifiants et forme de l'API du référentiel](../../docs/adr/0004-identifiants-referentiel.md) (`Proposé`).

## Interfaces

- **Fournit** : contrat et mock du référentiel, données fictives (identifiants partagés avec les comptes de test P1).
- **Utilise** : format du JWT et rôles de P1 (`platform/identity/docs/format-jwt.md`), format d'erreur
  commun de P3 (`platform/shell/errors/`), espace de travail pnpm + Nx de P3.
- **Attend** : que P1 refasse ses comptes de test à partir du jeu de données (proposition dans
  [docs/conventions-identifiants.md](docs/conventions-identifiants.md)) ; validation du modèle par le comité.

Les accords se notent dans [docs/coordination/interfaces.md](../../docs/coordination/interfaces.md).

## Autonomie

L'équipe décide seule de tout ce qui reste dans son dossier. Ce qui change le travail d'une autre
équipe passe par `interfaces.md` ; un choix structurant passe par un ADR `Proposé`.
Voir [orchestration.md](../../docs/coordination/orchestration.md).
