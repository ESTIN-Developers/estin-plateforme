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

## Sprint 1 — connexion, comptes et rôles

Objectif : une personne se connecte avec son adresse `@estin.dz` et retrouve les droits de son rôle ;
l'administration gère les comptes et les rôles depuis la plateforme, sans passer par la console
Keycloak. Le contrat du jeton ne change pas.

Backlog détaillé, règles, critères d'acceptation, plan de travail et risques :
[docs/backlog-sprint1.md](docs/backlog-sprint1.md).

| ID | User story | Priorité | Sprint | État |
|---|---|---|---|---|
| A1-01 | En tant qu'utilisateur, je veux me connecter avec mon email `@estin.dz` afin d'accéder à mon espace | M | S1 | À faire |
| A1-02 | En tant qu'administrateur, je veux créer, désactiver et modifier des comptes afin de gérer les accès | M | S1 | À faire |
| A1-03 | En tant qu'administrateur, je veux attribuer des rôles et des permissions afin de contrôler l'accès aux fonctionnalités | M | S1 | À faire |

Trois points de périmètre :

- **A1-01** est livrée par P1 pour le realm, les règles et les sessions, et par P3 pour la page de
  connexion de la coque (flux PKCE).
- **A1-03** n'ajoute pas de permissions au jeton : les permissions découlent des rôles, comme le fixe
  [ADR-0003](../../docs/adr/0003-claims-du-jeton.md). Aucun rôle nouveau au Sprint 1.
- **A1-02/A1-03** s'appuient sur Keycloak comme source des comptes : pas de nouveau stockage côté P1.

## Organisation du dossier

| Chemin | Contenu |
|---|---|
| `docs/` | Contrats rédigés : rôles, JWT, comptes de test, routes, [backlog du Sprint 1](docs/backlog-sprint1.md), [notes de version](docs/notes-de-version.md) |
| `contracts/` | Contrats machine : JSON Schema des claims, exemple de jeton |
| `keycloak/` | Realm de développement (source, générateur, export importable) |
| `auth/` | Paquet `@estin/identity-auth` (NestJS) et `@estin/identity-auth/testing` |

## Interfaces

- **Fournit** : format du JWT et rôles (à P2, P3 et toutes les équipes), comptes de test, règles de routage (à P3 pour le gabarit), `@estin/identity-auth`.
- **Prépare pour le Sprint 1** : API d'administration des comptes (`@estin/identity-admin`) et règles de connexion par adresse `@estin.dz` — voir le [backlog](docs/backlog-sprint1.md).
- **Attend** : alignement du contrat de P2 sur `department-head` et `person_id` ; branchement du guard par P3 dans l'application hôte ; page de connexion (P3) et montage de l'API d'administration (P3) ; vérification d'existence des personnes (P2).
- **Sources de vérité** : P2 pour les personnes et départements, P1 pour les rôles et les claims du jeton.

Les accords se notent dans [docs/coordination/interfaces.md](../../docs/coordination/interfaces.md).

## Autonomie

L'équipe décide seule de tout ce qui reste dans son dossier. Ce qui change le travail d'une autre
équipe passe par `interfaces.md` ; un choix structurant passe par un ADR `Proposé`.
Voir [orchestration.md](../../docs/coordination/orchestration.md).
