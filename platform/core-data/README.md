# P2 — Noyau de données

Charte de l'équipe. L'équipe la tient à jour elle-même.

## Équipe

Équipe 15 — module Master Scrum (2026-2027). Six membres :

| Membre | Rôle |
|---|---|
| Boudiaf Soufyane | Scrum Master |
| Athmani Amine | Product Owner |
| Taleb Mehdi | Développeur |
| Takouche Abderrahmane | Développeur |
| Aithammouda Rabia | Développeur |
| Bekkar Djalel | Développeur |

Répartition : un Product Owner, un Scrum Master et quatre développeurs (backend, données/Prisma,
qualité/contrat).

**Objectif du Sprint 1 (prolongé)** : remplacer la maquette par un service NestJS lisant
PostgreSQL via Prisma, **derrière le même contrat** (`/api/v1/core-data/…`), pour la revue du
14 décembre 2026.

## Livrables du Sprint 1 — service réel

Le Sprint 1 porte sur le remplacement de la maquette, à contrat inchangé (v0.2.0).

- [x] Paquet `@estin/core-data-api` (NestJS 12, port 3333, préfixe `/api/v1/core-data`)
- [x] Six ressources en lecture : départements, années, promotions, salles, enseignants, étudiants
- [x] Client Prisma, migration initiale `core_data` et *seed* déterministe depuis `data/*.json`
- [x] Authentification `@estin/identity-auth`, rôles P1 et filtrage des champs sensibles (loi 18-07)
- [x] Pagination, filtres, tris, `?ids=`, recherche `q`, erreurs au format P3
- [x] 70 tests, conformité OpenAPI et non-régression face aux 13 réponses de la maquette 4011
- [x] Documentation : `api/README.md`, `NOTES-DE-VERSION.md` 0.3.0, ADR-0007 (`Proposé`)
- [ ] Branchement dans l'API hôte et le Docker Compose — **P3** (P2-S2-11)
- [ ] PostgreSQL de test dans la CI — **P3** (demande dans `interfaces.md`)
- [ ] Validation du modèle et des ADR par le comité — **comité**

Détail d'exploitation : [api/README.md](api/README.md).

## Livrables du Sprint 3 - lot 1 (2026-12-22)

- [x] Contrat v1.0.0 final : 0 erreur / 0 avertissement, 30 tests de contrat
- [x] Import CSV int?gr? (lot 2) : dry-run, application partielle et atomique, rapport relisible
- [x] D?monstration rejou?e deux fois, dont l'import
- [x] Preuves : `docs/preuves-sprint3.md` (146 tests API, import 1 000 lignes en 1,5 s)
- [x] Notifications in-app et fichiers r?introduits et impl?ment?s par le lot 3 (PR #53) et le service de fichiers (PR #54)
- [ ] Branchement dans l'h?te et Compose - P3 (issue #32) ; snippet, image et bloc Compose dans `docs/integration-p3.md`
- [ ] Mesure des index sur un volume r?el (le jeu de d?monstration est trop petit)
- [x] PR #20 et PR #23 fusionn?es dans `main` (22 d?c. 2026) ; liste de migrations ? jour (issue #10)

## Livrables du Sprint 2 — lot 1 (2026-12-14)

- [x] Contrat **v1.0.0** additif : `POST`/`PATCH` étudiants, enseignants et salles (les 12 opérations de lecture restent inchangées)
- [x] Écriture réservée à `administration` : validation accumulée `422`, doublons `409`, transaction étudiant + inscription, identifiants par séquences PostgreSQL
- [x] Service **0.4.0** : **114 tests** (70 existants + 44 nouveaux), 13 réponses golden inchangées
- [x] Documentation : `api/README.md`, `NOTES-DE-VERSION.md` 0.4.0, ADR-0008 (`Proposé`), lignes P2 d'`interfaces.md`
- [x] Démonstration rejouable : `platform/core-data/scripts/demo-sprint2.ps1` (répétée deux fois)
- [ ] Lots 2 et 3 (import CSV, notifications, fichiers) — équipiers A et B

## Livrables — Sauvegardes automatiques (A2-06, issue #13)

- [x] Politique de sauvegarde et de restauration : ADR-0012 (`Proposé`), fréquence/rétention/
      chiffrement/RPO/RTO proposés à la validation DSI
- [x] Scripts `platform/core-data/ops/backup/` : `backup.sh` (un dump custom par schéma,
      checksum SHA-256, chiffrement OpenSSL optionnel, rotation 7/4, journal), `restore.sh`
      (garde-fous base non vide et base de dev), `notify.sh` (journal + webhook optionnel),
      `backup.ps1` (wrapper Windows via Docker), `test-restore.sh`
- [x] Test de restauration de bout en bout exécuté avec Docker (conteneur jetable
      `estin-backup-test`) : 9 tables et séquences identiques, service démarré sur la base
      restaurée (`/api/v1/core-data/health`), dump corrompu + alerte, refus base non vide,
      rotation — voir [docs/sauvegardes.md](docs/sauvegardes.md)
- [x] Documentation DSI et proposition P3 :
      [docs/sauvegardes.md](docs/sauvegardes.md),
      [docs/backup-cron-proposition.md](docs/backup-cron-proposition.md)
- [ ] Planification et alerte sur staging — **P3** (demande dans `interfaces.md`, issue #27)
- [ ] Validation de la politique par la **DSI** (ADR-0012 `Proposé`)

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
| `api/` | Service NestJS `@estin/core-data-api` (lecture et écriture PostgreSQL, tests, golden, script de démonstration) |
| `src/` | Point d'entrée du paquet ; `src/generated/` : types **générés** ; `src/__tests__/` : tests |
| `prisma/` | Schéma Prisma (`core_data`), migrations versionnées ; configuration dans `prisma.config.ts` |
| `prisma/migrations/` | Migration initiale appliquée par `pnpm --filter @estin/core-data-api db:setup` |
| `data/` | Jeu de données fictives (JSON), **généré** : ne pas éditer à la main |
| `mock/` | Maquettes (Prism, serveur alimenté par les données) et jetons de test |
| `scripts/` | Génération du contrat publié et des types, linter du contrat, génération et vérification des données |
| `ops/backup/` | Scripts de sauvegarde/restauration PostgreSQL, alerte, wrapper Windows, test de bout en bout |
| `docs/` | Modèle de données, convention d'identifiants, fichiers (`fichiers.md`), sauvegardes (`sauvegardes.md`), proposition de planification P3 (`backup-cron-proposition.md`) |
| `NOTES-DE-VERSION.md` | Notes de version et exemples d'utilisation pour les équipes métier |

Démarrage rapide du service (PostgreSQL requis) :

```powershell
pnpm --filter @estin/core-data-api db:generate
pnpm --filter @estin/core-data-api db:setup
pnpm --filter @estin/core-data-api build
pnpm --filter @estin/core-data-api start   # http://localhost:3333/api/v1/core-data/health
```

Sans base, la maquette reste disponible : `node platform/core-data/mock/server.mjs`, puis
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

Commandes du service : `pnpm --filter @estin/core-data-api <build|lint|test|db:setup|db:seed|start>`.

Décisions structurantes proposées : [ADR-0004 — Identifiants et forme de l'API du référentiel](../../docs/adr/0004-identifiants-referentiel.md),
[ADR-0007 — Service du référentiel adossé à PostgreSQL](../../docs/adr/0007-service-referentiel.md),
[ADR-0008 — API d'écriture du référentiel](../../docs/adr/0008-api-ecriture-referentiel.md) et
[ADR-0012 — Politique de sauvegarde PostgreSQL](../../docs/adr/0012-politique-sauvegarde-postgresql.md) (`Proposé`).

Sauvegardes et reprise après incident : `platform/core-data/ops/backup/` et
[docs/sauvegardes.md](docs/sauvegardes.md). Test de bout en bout rejouable :
`bash platform/core-data/ops/backup/test-restore.sh` (conteneur jetable `estin-backup-test`
uniquement, image `postgres:18.6`). Planification et alerte sur staging : proposition à P3 dans
[docs/backup-cron-proposition.md](docs/backup-cron-proposition.md).

## Interfaces

- **Fournit** : contrat et mock du référentiel, données fictives (identifiants partagés avec les comptes de test P1).
- **Utilise** : format du JWT et rôles de P1 (`platform/identity/docs/format-jwt.md`), format d'erreur
  commun de P3 (`platform/shell/errors/`), espace de travail pnpm + Nx de P3.
- **Attend** : que P1 refasse ses comptes de test à partir du jeu de données (proposition dans
  [docs/conventions-identifiants.md](docs/conventions-identifiants.md)) et réaligne le realm sur
  `dep-0001`…`dep-0003` ; que P3 branche le service dans l'API hôte/le Compose, fournisse
  PostgreSQL en CI et intègre la planification + l'alerte des sauvegardes sur staging (issue #27) ;
  la validation du modèle, de l'ADR-0012 et de la politique de sauvegarde (RPO/RTO, rétention,
  chiffrement) par le comité et la DSI.

Les accords se notent dans [docs/coordination/interfaces.md](../../docs/coordination/interfaces.md).

## Autonomie

L'équipe décide seule de tout ce qui reste dans son dossier. Ce qui change le travail d'une autre
équipe passe par `interfaces.md` ; un choix structurant passe par un ADR `Proposé`.
Voir [orchestration.md](../../docs/coordination/orchestration.md).
