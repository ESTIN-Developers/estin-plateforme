# P1 — Identité et accès

Charte de l'équipe. L'équipe la tient à jour elle-même.

## Mission

Que chaque équipe sache **qui appelle** et **ce qu'il a le droit de faire**, sans réécrire
l'authentification. Tout endpoint est fermé tant qu'un rôle n'y est pas explicitement autorisé.

## Périmètre exclusif

`platform/identity/` : SSO (Keycloak), rôles et permissions, passerelle d'API, bibliothèque de
vérification des jetons. Clients : toutes les équipes.

## Livrables du Sprint 0

- [ ] Liste des rôles (étudiant, enseignant, administration, chef de département) et des permissions de base — à faire valider en comité
- [ ] Format du JWT documenté : champs disponibles (identifiant, rôles, département), exemple de jeton décodé
- [ ] Comptes de test pour chaque rôle (fictifs), alignés sur les identifiants du jeu de données de P2
- [ ] Règles de nommage des routes derrière la passerelle (`/api/v1/<module>/…`)
- [ ] Configuration Keycloak exportable (realm de développement) servant de « faux serveur » d'authentification
- [ ] Bibliothèque de vérification des jetons pour NestJS (`@estin/identity-auth`) : guard, décorateur `@Roles(...)`, accès à l'utilisateur courant

## Interfaces

- **Fournit** : format du JWT et rôles (à P2, P3 et toutes les équipes), comptes de test, règles de routage (à P3 pour le gabarit).
- **Attend** : identifiants des personnes fictives de P2 ; schéma du format d'erreur commun de P3.

Les accords se notent dans [docs/coordination/interfaces.md](../../docs/coordination/interfaces.md).

## Autonomie

L'équipe décide seule de tout ce qui reste dans son dossier. Ce qui change le travail d'une autre
équipe passe par `interfaces.md` ; un choix structurant passe par un ADR `Proposé`.
Voir [orchestration.md](../../docs/coordination/orchestration.md).
