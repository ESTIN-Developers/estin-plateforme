# Interfaces entre équipes

Tableau vivant des dépendances. Chaque équipe met à jour **ses propres lignes** ; une équipe qui a
besoin de quelque chose d'une autre ajoute une ligne avec le statut `Demandé`.

Statuts : `Demandé` → `Accepté` → `Brouillon publié` → `Stable (v1)`.

| Fournisseur | Consommateur(s) | Interface | Emplacement | Statut | Demande / remarques |
|---|---|---|---|---|---|
| P1 | Toutes | Liste des rôles et permissions de base | `platform/identity/docs/roles-et-permissions.md` | Brouillon publié | À valider en comité. Codes : `student`, `teacher`, `administration`, `department-head` |
| P1 | P2, P3, toutes | Format du JWT (identifiant, rôles, département) | `platform/identity/docs/format-jwt.md`, `contracts/jwt-claims.schema.json` | Brouillon publié | Claims `person_id`, `roles`, `department_id` ; ADR-0003 Proposé |
| P1 | Toutes | Comptes de test par rôle | `platform/identity/docs/comptes-de-test.md` | Brouillon publié | 8 comptes, mot de passe `estin-dev` ; convention `<préfixe>-<4 chiffres>` |
| P1 | P3, toutes | Règles de nommage des routes derrière la passerelle | `platform/identity/docs/routes-passerelle.md` | Brouillon publié | Inclut « fermé par défaut », `@Public()` réservé aux sondes de santé |
| P2 | Stages, PFE, scolarité, EDT | Contrat OpenAPI du référentiel (lecture) | `platform/core-data/` | Demandé | |
| P2 | Toutes | Serveur de maquettes du référentiel | `platform/core-data/` | Demandé | |
| P2 | Toutes | Jeu de données fictives | `platform/core-data/` | Demandé | Identifiants cohérents avec les comptes de test P1 |
| P1 | Toutes | Bibliothèque NestJS de vérification des jetons (`@estin/identity-auth`) | `platform/identity/` | Accepté | Démarre dès que l'espace pnpm + Nx de P3 existe |
| P1 | P3, toutes | Realm Keycloak de développement (faux serveur d'authentification) | `platform/identity/keycloak/import/realm-estin-dev.json` | Brouillon publié | Keycloak 26.x ; clients `estin-shell` (PKCE) et `estin-dev-cli` |
| P3 | P1, P2, toutes | Espace de travail pnpm + Nx (configuration racine) | racine ; règles : `platform/shell/docs/conventions-monorepo.md` §8, `frontieres-nx.md` | Brouillon publié | pnpm 12.16.1, Nx 23.3.1, Node 24.15, TypeScript 6.0, ESLint 10, Vitest 5, NestJS 12 (ESM), Next 16. Tout `package.json` sous `platform/**` ou `modules/**` est un paquet : P1 et P2 n'ont qu'à ajouter le leur (modèle : `platform/shell/nest/`) |
| P3 | Toutes | Gabarit de module (front + back) | `platform/shell/template/module/`, `pnpm module:creer` ; exemple `modules/hello/` | Brouillon publié | Crée backend NestJS + frontend + contrat OpenAPI + tests, et branche le module dans la coque |
| P3 | Toutes | Pipeline CI minimal | `.github/workflows/ci.yml` | Brouillon publié | Format, lint (frontières incluses), tests, build avec `nx affected` sur chaque PR |
| P3 | Toutes | Guide d'intégration d'un module | `platform/shell/docs/guide-integration-module.md` | Brouillon publié | Gabarit → authentification (realm P1) → mock du référentiel (P2) → PR |
| Toutes | Toutes | Format d'erreur commun `{ code, message, detail }` | `platform/shell/errors/` (`error.schema.json`, `catalogue.json`, paquet `@estin/shell-errors`) | Brouillon publié | Codes en anglais ; **réponse à P1** : `AUTH_TOKEN_MISSING`, `AUTH_TOKEN_INVALID`, `AUTH_TOKEN_EXPIRED`, `AUTH_FORBIDDEN` réservés à P1 dans le catalogue. Filtre NestJS global fourni par `@estin/shell-nest` |
| P3 | Toutes | Design system v0.1 (`AppShell`, `PageHeader`, `Button`, `TextField`, `DataTable`, `Alert`) | `platform/shell/ui/` (`@estin/shell-ui`) | Brouillon publié | Spécification dans `platform/shell/ui/README.md` |
| P3 | P1, toutes | Docker Compose de développement (PostgreSQL 18.6, Keycloak 26.8.1, Caddy 2.11.7) | `platform/shell/infra/` | Brouillon publié | **Réponse à P1** : monte `platform/identity/keycloak/import/` avec `--import-realm` ; Caddy route `/auth/*` → Keycloak, `/api/*` → API hôte sans toucher `Authorization`, ajoute `X-Request-Id`. Émetteur fixé à `http://localhost:8080/realms/estin` |
| P3 | P1 | Emplacement du guard global « fermé par défaut » | `platform/shell/nest/src/auth/shell-auth.module.ts` | Brouillon publié | Guard provisoire (tout refusé sauf `@Public()`) et `@Public()` / `@Roles()` provisoires aux mêmes noms, en attendant `@estin/identity-auth` |
| P3 | P1 | Signalement des nouveaux `@Public()` en CI | `.github/workflows/` | Accepté | **Réponse à P1** : prévu au Sprint 1 (étape CI qui liste les `@Public()` ajoutés par la PR et demande la relecture de P1) |
| P1 | P3, toutes | `@estin/identity-auth` branchable dans l'application hôte | `platform/identity/` | Demandé | **Demande P3** : paquet ESM (NestJS 12), tags `scope:platform`, `scope:identity`, `type:backend`, scripts `build`/`lint`/`test` ; exporte un module ou guard à enregistrer comme `APP_GUARD`, `Public`, `Roles`, l'utilisateur courant ; erreurs levées au format commun (corps `{ code, message, detail }`, codes `AUTH_*`) ; configuration par variables d'environnement (`IDENTITY_ISSUER_URL`…). P3 fait le branchement dans `ShellAuthModule` |
| P1 | P3 | Connexion de la coque (client `estin-shell`, PKCE) | `platform/identity/` | Demandé | **Demande P3** : confirmer le flux attendu côté navigateur (URL de redirection `http://localhost:3000/*` et `http://localhost:8000/*`), pour le Sprint 1 |
| P2 | P3, toutes | `@estin/core-data-contracts` (types générés du contrat) | `platform/core-data/` | Demandé | **Demande P3** : paquet ESM, tags `scope:platform`, `scope:core-data`, `type:lib`, types générés par `openapi-typescript` ; utilisé par les backends des modules |
| P2 | P3 | Chemin stable du contrat du référentiel | `platform/core-data/contracts/referentiel.openapi.yaml` | Demandé | **Demande P3** : ce chemin est monté dans le mock Prism du Docker Compose (port 4010) et cité dans le guide ; prévenir P3 s'il change |
| P2 | P1, toutes | Identifiants des personnes fictives alignés sur les comptes de test P1 | `platform/core-data/` | Demandé | **Demande P1** : le jeu de données contient `etu-0001`, `etu-0002`, `ens-0001`…`ens-0004`, `adm-0001`, `dep-0001`, `dep-0002` avec type et département de `platform/identity/docs/comptes-de-test.md` ; convention `<préfixe>-<4 chiffres>` ; P2 fait foi pour noms et libellés |
| P2 | P1 | Découpage des champs sensibles des fiches étudiants | `platform/core-data/` | Demandé | **Demande P1** : quels champs un `teacher` peut lire (voir note ¹ de `roles-et-permissions.md`) |
