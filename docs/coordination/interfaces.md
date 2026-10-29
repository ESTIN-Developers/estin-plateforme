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
| P3 | P1, P2, toutes | Espace de travail pnpm + Nx (configuration racine) | racine | Demandé | P1 et P2 en ont besoin pour brancher leurs paquets |
| P3 | Toutes | Gabarit de module (front + back) | `platform/shell/` | Demandé | |
| P3 | Toutes | Pipeline CI minimal | `.github/workflows/` | Demandé | |
| P3 | Toutes | Guide d'intégration d'un module | `platform/shell/` | Demandé | |
| Toutes | Toutes | Format d'erreur commun `{ code, message, detail }` | `platform/shell/` (schéma JSON) | Demandé | P3 publie le schéma, P1 et P2 l'utilisent |
| P2 | P1, toutes | Identifiants des personnes fictives alignés sur les comptes de test P1 | `platform/core-data/` | Demandé | **Demande P1** : le jeu de données contient `etu-0001`, `etu-0002`, `ens-0001`…`ens-0004`, `adm-0001`, `dep-0001`, `dep-0002` avec type et département de `platform/identity/docs/comptes-de-test.md` ; convention `<préfixe>-<4 chiffres>` ; P2 fait foi pour noms et libellés |
| P2 | P1 | Découpage des champs sensibles des fiches étudiants | `platform/core-data/` | Demandé | **Demande P1** : quels champs un `teacher` peut lire (voir note ¹ de `roles-et-permissions.md`) |
| P3 | P1 | Keycloak dans le Docker Compose (dev + staging) | `platform/shell/` | Demandé | **Demande P1** : Keycloak 26.x, import de `platform/identity/keycloak/import/` avec `--import-realm` ; Caddy route `/auth/*` vers Keycloak et `/api/*` vers le backend sans retirer `Authorization` ; ajoute `X-Request-Id` |
| P3 | P1 | Codes d'erreur `AUTH_*` dans le schéma d'erreur commun | `platform/shell/` | Demandé | **Demande P1** : réserver `AUTH_TOKEN_MISSING`, `AUTH_TOKEN_INVALID`, `AUTH_TOKEN_EXPIRED`, `AUTH_FORBIDDEN` (voir `format-jwt.md` §5) |
| P3 | P1 | Signalement des routes `@Public()` en revue | CI / lint | Demandé | **Demande P1** : une vérification CI (ou règle de lint) qui liste les nouveaux `@Public()` d'une PR pour relecture P1 ; CODEOWNERS ne suffit pas car le décorateur vit dans `modules/` |
