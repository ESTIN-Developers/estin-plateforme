# Dossier de passation — Plateforme intégrée ESTIN

- **De** : @dalil (chef d'orchestre) et les sessions Claude qui ont joué P1, P2 et P3 pendant le Sprint 0
- **À** : les étudiants qui reprennent l'architecture de la plateforme et son pilotage fonctionnel
- **État au** : 30 octobre 2026 (fin du Sprint 0)

Ce dossier dit **où en est le projet, ce qu'il reste à faire en premier et comment le reprendre**.
Les règles du projet ne sont pas répétées ici : elles sont dans le [cadre de travail](../cadre-de-travail.md)
et dans [orchestration.md](../coordination/orchestration.md), qui restent la référence.

| Document | Pour qui | Contenu |
|---|---|---|
| Ce fichier | Tous les repreneurs | État du dépôt, premières actions, poste de travail, pièges connus |
| [roles-et-synchronisation.md](roles-et-synchronisation.md) | Équipe architecture, cellule fonctionnelle, référents | Qui fait quoi, et comment se synchroniser avec les équipes de développement métier |
| [passation-officielle-architecture.pdf](passation-officielle-architecture.pdf) | Équipes architecture, comité | Passation officielle : principes à respecter, décisions réservées au chef d'orchestre, accusé de réception à signer |

## 1. Ce qui existe

L'architecture est fixée : monolithe modulaire dans un monorepo ([ADR-0001](../adr/0001-monolithe-modulaire.md)),
stack TypeScript / NestJS / Next.js / pnpm + Nx / PostgreSQL + Prisma / Keycloak ([ADR-0002](../adr/0002-stack-technique.md)).

| Équipe | Livré dans `main` (Sprint 0) | Charte |
|---|---|---|
| P1 — Identité et accès | Rôles et permissions, format du JWT (claims `person_id`, `roles`, `department_id`), comptes de test, règles de routage, realm Keycloak de développement | [platform/identity/README.md](../../platform/identity/README.md) |
| P2 — Noyau de données | Modèle des données de référence, contrat OpenAPI du référentiel en lecture, jeu de données fictives (`etu-0001`, `ens-0001`…), maquettes Prism | [platform/core-data/README.md](../../platform/core-data/README.md) |
| P3 — Coque et DevOps | Espace de travail pnpm + Nx, coque Next.js, API hôte NestJS, gabarit de module et « Hello module », CI (lint, tests, build), format d'erreur commun, design system, Docker Compose de dev, guide d'intégration | [platform/shell/README.md](../../platform/shell/README.md) |

Le jalon du Sprint 0 est atteint sur le fond : une équipe métier peut **créer son module depuis le
gabarit, s'authentifier sur un faux serveur et appeler des API simulées** (voir le
[guide d'intégration d'un module](../../platform/shell/docs/guide-integration-module.md)).

## 2. Travail terminé mais pas encore fusionné

Ces branches locales contiennent du travail relu par ses auteurs mais pas encore passé par PR.
**Première tâche des repreneurs** : les pousser, ouvrir une PR par branche, relire, fusionner.

| Ordre | Branche | Contenu | Point d'attention |
|---|---|---|---|
| 1 | `claude/p1-identite-sprint0-df72c5` (4 commits) | Comptes de test alignés sur le jeu de données P2, bibliothèque `@estin/identity-auth` (guard global fermé par défaut) | Modifie `pnpm-lock.yaml` |
| 2 | `claude/p2-noyau-sprint0-2fe6d4` | Contrat v0.2.0 aligné sur P1 et P3, paquet `@estin/core-data-contracts` (types générés), schéma Prisma `core_data`, ce dossier de passation | Cassant par rapport à 0.1.0 (départements `dep-0001`…) ; ne touche pas `pnpm-lock.yaml` : P3 doit le régénérer (`pnpm install`) juste après la fusion |
| 3 | `feat/shell-portail` (1 commit) | Portail public de la plateforme aux couleurs de l'ESTIN | À valider visuellement par le comité avant fusion |
| — | `claude/p2-noyau-sprint0-e688cd`, `claude/p3-coque-sprint0-de0f90` | Anciennes versions, reprises ou remplacées par les branches ci-dessus | À supprimer après vérification |

Conflit attendu à chaque fusion : `docs/coordination/interfaces.md` (chaque équipe ajoute ses lignes) — garder toutes les lignes.

## 3. Décisions qui attendent le comité

| Sujet | Où | Proposé par |
|---|---|---|
| ADR-0003 — Claims du jeton d'accès | [docs/adr/0003-claims-du-jeton.md](../adr/0003-claims-du-jeton.md) | P1 |
| ADR-0004 — Identifiants et forme de l'API du référentiel | [docs/adr/0004-identifiants-referentiel.md](../adr/0004-identifiants-referentiel.md) | P2 |
| Rôles et permissions de base | `platform/identity/docs/roles-et-permissions.md` | P1 |
| Modèle des données de référence | `platform/core-data/docs/modele-donnees.md` | P2 |
| Champs sensibles des fiches étudiants (`birthDate`, `birthPlace` réservés à l'administration et à l'intéressé) | `platform/core-data/docs/modele-donnees.md` | P2 |
| Portail public | branche `feat/shell-portail` | P3 |

Le premier comité de la reprise devrait trancher ces six points : tant qu'ils restent `Proposé`,
les équipes métier construisent sur des bases qui peuvent bouger.

## 4. Demandes ouvertes entre équipes

Elles sont dans [interfaces.md](../coordination/interfaces.md), statut `Demandé`. À la reprise :

- **P1 → P3** : `@estin/identity-auth` à brancher dans l'application hôte ; flux de connexion de la coque (client `estin-shell`, PKCE).
- **P1 ← P2** : comptes de test refaits à partir du jeu de données (fait sur la branche P1, à fusionner).
- **P3 ← P2** : dépendances de `@estin/core-data-contracts` dans `pnpm-lock.yaml`, et autoriser le script d'installation de Prisma (`allowBuilds`).

## 5. Prochain sprint (Sprint 1) — ce que les chartes prévoient

| Équipe | Priorités |
|---|---|
| P1 | Brancher `@estin/identity-auth` dans la coque ; connexion PKCE ; tester l'import du realm sur un vrai Keycloak |
| P2 | Service NestJS du référentiel (lecture PostgreSQL via Prisma) qui remplace la maquette derrière le même contrat ; premiers besoins des domaines (filtres, champs) |
| P3 | Environnement de recette (staging) déployé depuis `main` ; signalement des `@Public()` en CI ; migrations Prisma en CI ; composants manquants du design system |
| Domaines métier | Créer leur module depuis le gabarit, publier leur contrat OpenAPI, développer contre les maquettes |

## 6. Poste de travail

Procédure complète : [guide d'intégration, étape 0](../../platform/shell/docs/guide-integration-module.md).
En bref :

```bash
corepack enable          # sinon, préfixer chaque commande par « corepack pnpm »
pnpm install
pnpm verifier            # lint + tests + build
docker compose -f platform/shell/infra/docker-compose.yml --profile referentiel up -d
pnpm dev                 # coque http://localhost:3000, API http://localhost:3333/api/v1
```

Sans Docker, on peut quand même travailler : `pnpm dev` pour la coque et l'API, et
`pnpm --filter @estin/core-data-contracts mock` pour la maquette du référentiel (port 4010).
Il n'y a alors ni Keycloak, ni PostgreSQL, ni Caddy.

## 7. Pièges connus

| Symptôme | Cause | Contournement |
|---|---|---|
| `'pnpm' n'est pas reconnu` pendant `pnpm dev` | pnpm accessible seulement via Corepack | `corepack enable` (droits administrateur sous Windows) |
| `ERR_PNPM_IGNORED_BUILDS` (prisma) | pnpm 12 bloque les scripts d'installation non approuvés | Demande ouverte à P3 (`allowBuilds`) ; `prisma validate` fonctionne sans |
| Spectral plante sous Node 24 | Dépendance incompatible | Utiliser Redocly (`pnpm --filter @estin/core-data-contracts lint`) |
| Next crée `platform/shell/web/AGENTS.md` au démarrage | Comportement par défaut de Next 16 | Ne pas le commiter ; à traiter par P3 (`agentRules: false` ou `.gitignore`) |
| Port 3000 déjà pris | Une autre coque tourne (autre branche) | `next dev --port 3001` dans `platform/shell/web` |
| `docker info` ne répond pas | Docker Desktop arrêté | Le démarrer, ou travailler sans Docker (voir §6) |

## 8. Première semaine des repreneurs

1. Constituer les équipes et nommer les rôles décrits dans [roles-et-synchronisation.md](roles-et-synchronisation.md).
2. Chaque équipe plateforme lit sa charte et y ajoute la liste de ses membres et son PO.
3. Fusionner les branches du §2, dans l'ordre.
4. Tenir le premier comité : trancher le §3.
5. Tenir le premier Scrum of Scrums avec les référents de domaine et ouvrir le
   [journal](../coordination/journal-scrum-of-scrums.md).
6. Faire une séance d'accueil pour les équipes métier (voir [roles-et-synchronisation.md §4](roles-et-synchronisation.md#4-accueillir-une-équipe-métier)).
