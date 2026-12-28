# P1 — Identité et accès

Charte de l'équipe. L'équipe la tient à jour elle-même.

## Mission

Que chaque équipe sache **qui appelle** et **ce qu'il a le droit de faire**, sans réécrire
l'authentification. Tout endpoint est fermé tant qu'un rôle n'y est pas explicitement autorisé.

## Périmètre exclusif

`platform/identity/` : SSO (Keycloak), rôles et permissions, passerelle d'API, bibliothèque de
vérification des jetons. Clients : toutes les équipes.

## Livrables du Sprint 0

- [x] Liste des rôles (étudiant, enseignant, administration, chef de département) et des permissions de base → [docs/roles-et-permissions.md](docs/roles-et-permissions.md) — **en attente de validation du comité**
- [x] Format du JWT documenté : champs disponibles (identifiant, rôles, département), exemple de jeton décodé → [docs/format-jwt.md](docs/format-jwt.md), [JSON Schema](contracts/jwt-claims.schema.json), [ADR-0003](../../docs/adr/0003-claims-du-jeton.md) (Proposé)
- [x] Comptes de test pour chaque rôle (fictifs), alignés sur les identifiants du jeu de données de P2 → [docs/comptes-de-test.md](docs/comptes-de-test.md) (alignement vérifié par le générateur du realm et par les tests)
- [x] Règles de nommage des routes derrière la passerelle (`/api/v1/<module>/…`) et « fermé par défaut » → [docs/routes-passerelle.md](docs/routes-passerelle.md)
- [x] Configuration Keycloak exportable (realm de développement) servant de « faux serveur » d'authentification → [keycloak/](keycloak/README.md) (import non encore testé sur un Keycloak réel)
- [x] Bibliothèque de vérification des jetons pour NestJS (`@estin/identity-auth`) : guard, décorateur `@Roles(...)`, accès à l'utilisateur courant → [auth/](auth/README.md) — branchement dans l'application hôte : P3

## Sprint 1

Backlog détaillé, règles, critères d'acceptation, plan de travail et risques :
[docs/backlog-sprint1.md](docs/backlog-sprint1.md).

- [x] **A1-01** Connexion avec une adresse @estin.dz → [docs/A1-auth.md](docs/A1-auth.md), [ADR-0005](../../docs/adr/0005-connexion-coque-oidc.md) (Proposé) — branchement dans la coque et montage du thème : P3
- [x] **A1-02** Gestion des comptes par un administrateur → [docs/A1-auth.md §7](docs/A1-auth.md#7-gestion-des-comptes-par-un-administrateur-a1-02), [ADR-0006](../../docs/adr/0006-gestion-des-comptes.md) (Proposé) — branchement : P3


## Sprint 3

- [x] **A1-08** Double authentification TOTP des rôles sensibles → [docs/A1-auth.md §10](docs/A1-auth.md#10-double-authentification-totp-a1-08), [ADR-0010](../../docs/adr/0010-double-authentification.md) (Proposé) — flux `browser-estin-mfa` du realm, vérifié sur Keycloak 26.8.1
- [x] **A1-06** Journal d'audit des comptes : entrées persistées (schéma `identity_audit`) et
  consultation réservée à `administration` (y compris `account.roles_replaced` d'A1-03) →
  [docs/A1-audit.md](docs/A1-audit.md), [accounts/README.md](accounts/README.md), contrat
  OpenAPI 0.7.0 — branchement et `IDENTITY_AUDIT_DATABASE_URL` en staging : P3 (demande dans
  `interfaces.md`)

## Sprint 2

- [x] **A1-03** Attribution des rôles et permissions → [docs/A1-roles.md](docs/A1-roles.md), catalogue [contracts/roles.json](contracts/roles.json) — branchement P2/P3 : voir `docs/coordination/interfaces.md`

## Organisation du dossier

| Chemin | Contenu |
|---|---|
| `docs/` | Contrats rédigés : rôles, JWT, comptes de test, routes, [backlog du Sprint 1](docs/backlog-sprint1.md), [notes de version](docs/notes-de-version.md) |
| `contracts/` | Contrats machine : JSON Schema des claims, exemple de jeton, OpenAPI `identity.openapi.yaml` |
| `keycloak/` | Realm de développement (source, générateur, export importable), thème `estin` |
| `core/` | Paquet `@estin/identity-core` : jetons, rôles, règle `@estin.dz` (sans framework) |
| `auth/` | Paquet `@estin/identity-auth` (NestJS) et `@estin/identity-auth/testing` |
| `accounts/` | Paquet `@estin/identity-accounts` : API de gestion des comptes (A1-02) |
| `web/` | Paquet `@estin/identity-web` : connexion OIDC de la coque Next.js, pages d'administration |

## Interfaces

- **Fournit** : format du JWT et rôles (à P2, P3 et toutes les équipes), comptes de test, règles de routage (à P3 pour le gabarit), `@estin/identity-auth`.
- **Attend** : alignement du contrat de P2 sur `department-head` et `person_id` ; branchement du guard par P3 dans l'application hôte.
- **Sources de vérité** : P2 pour les personnes et départements, P1 pour les rôles et les claims du jeton.

Les accords se notent dans [docs/coordination/interfaces.md](../../docs/coordination/interfaces.md).

## Autonomie

L'équipe décide seule de tout ce qui reste dans son dossier. Ce qui change le travail d'une autre
équipe passe par `interfaces.md` ; un choix structurant passe par un ADR `Proposé`.
Voir [orchestration.md](../../docs/coordination/orchestration.md).
