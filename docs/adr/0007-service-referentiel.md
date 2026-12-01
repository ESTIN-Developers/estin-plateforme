# ADR-0007 — Service du référentiel adossé à PostgreSQL

- **Statut** : Proposé
- **Date** : 2026-12-01
- **Proposé par** : P2 — Noyau de données
- **Équipes impactées** : P3 (API hôte, Docker Compose, CI), P1 (jetons et rôles), toutes les
  équipes métier qui consomment le référentiel

## Contexte

Le référentiel est publié depuis le Sprint 0 sous forme de contrat OpenAPI v0.2.0 et d'une maquette
« données » sur le port `4011`. La maquette lit un jeu JSON en mémoire : elle ne persiste rien, ne
vérifie pas les jetons et ne peut pas porter les règles de lecture (pagination, filtres, champs
sensibles) au-delà du volume actuel.

Le Sprint 1 prolongé doit remplacer la maquette par un vrai service, sans modifier le contrat : les modules
métier ne doivent voir changer ni les chemins, ni les identifiants, ni les formes de réponse. Le
service doit aussi s'intégrer aux choix déjà actés : NestJS 12 en ESM (ADR-0002), erreurs au format
commun de P3, authentification par `@estin/identity-auth` (P1), données fictives uniquement
(loi 18-07), et aucune modification des fichiers racine gérés par P3.

## Options envisagées

1. **Garder la maquette 4011** — aucun coût de développement, mais pas de persistance, pas de
   vérification des jetons, et un jeu de données chargé en mémoire qui ne peut pas devenir la
   source de vérité du référentiel.
2. **Service NestJS + Prisma + PostgreSQL** — même pile que le reste de la plateforme, schéma
   relationnel explicite, migrations versionnées, *seed* déterministe, client typé partagé avec
   les tests. Coût : une base à provisionner et un branchement P3.
3. **Service NestJS + un autre accès SQL (TypeORM, SQL brut)** — viable, mais introduit un second
   ORM ou des requêtes non typées, alors que Prisma est déjà la dépendance de validation du
   contrat et que le schéma `core_data` est écrit en Prisma depuis le Sprint 0.

## Décision

Option 2. Le référentiel est servi par le paquet `@estin/core-data-api`
(`platform/core-data/api/`), en **lecture seule**, sur le port `3333` et sous le préfixe
`/api/v1/core-data` :

- **Contrat inchangé** : le service implémente le contrat v0.2.0 ; les types publiés restent
  `@estin/core-data-contracts`. Toute divergence est un incident, pas une évolution de contrat.
- **Base** : PostgreSQL, schéma `core_data`, décrit par `platform/core-data/prisma/schema.prisma`.
  Les migrations sont versionnées dans `platform/core-data/prisma/migrations/` et appliquées par
  `pnpm --filter @estin/core-data-api db:setup`. Le *seed* est déterministe et rejouable depuis
  `platform/core-data/data/*.json` (identifiants et comptes de P1 alignés).
- **Lecture** : une requête par liste, puis filtrage/tri/pagination dans le service ; la fiche
  étudiant projette l'inscription la plus récente. Les champs `birthDate` et `birthPlace` sont
  absents de la réponse sauf pour `administration` et l'étudiant lui-même.
- **Authentification** : `@estin/identity-auth` fournit le guard global fermé par défaut et les
  décorateurs `@Roles()` / `@Public()` ; seul `/health` est public. L'émetteur est
  `IDENTITY_ISSUER_URL` (realm `estin` de P1).
- **Erreurs** : format `{ code, message, detail }` et codes du catalogue de P3 ; validation en
  `422 VALIDATION_FAILED` avec `detail.fields[]`.
- **Non-régression** : 13 réponses de la maquette `4011` sont figées dans `api/test/golden/` et
  comparées au service ; les tests d'intégration vérifient aussi les rôles et les erreurs.
- **Déploiement** : le service s'appelle directement sur `3333` tant que P3 n'a pas branché l'API
  hôte et le Compose ; le branchement reste une demande P3 (aucun fichier de `platform/shell/`
  n'est modifié par P2).

## Conséquences

- P3 doit enregistrer le service dans l'API hôte et le Docker Compose (`depends_on: postgres`,
  `DATABASE_URL`, healthcheck, profil `referentiel`), puis exécuter les migrations au déploiement.
- La CI doit fournir un PostgreSQL peuplé pour les tests d'intégration ; les tests unitaires
  restent sans base. Le *seed* doit être rejoué avant la suite.
- P3 doit enregistrer les dépendances du service dans `pnpm-lock.yaml` et autoriser les scripts
  d'installation de Prisma (`allowBuilds`) ; P2 ne modifie pas les fichiers racine.
- La recherche `q` est normalisée en mémoire au Sprint 1. Le passage en SQL (`unaccent`, index)
  est planifié au Sprint 3 ; le contrat ne change pas.
- Les ordres par défaut non spécifiés par le contrat sont figés pour la non-régression :
  départements par `id`, promotions et salles par `code`, personnes par `lastName`.
- Le service reste en lecture seule : les écritures, l'historique des inscriptions et les matières
  sont hors périmètre du Sprint 1.
- L'ADR reste `Proposé` jusqu'à la revue de sprint et la validation du comité d'architecture.
