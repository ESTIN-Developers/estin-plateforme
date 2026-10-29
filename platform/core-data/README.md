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

- [ ] Modèle des données de référence (diagramme de classes) — à faire valider en comité
- [ ] Contrat OpenAPI 3.1 du référentiel : lecture des étudiants, enseignants, promotions, salles (`/api/v1/core-data/…`)
- [ ] Serveur de maquettes (mock) qui répond selon ce contrat
- [ ] Jeu de données fictives réaliste — **aucune donnée réelle** (loi 18-07)

## Interfaces

- **Fournit** : contrat et mock du référentiel, données fictives (identifiants partagés avec les comptes de test P1).
- **Attend** : format du JWT et rôles de P1 (pour la sécurité du contrat) ; schéma du format d'erreur commun de P3.

Les accords se notent dans [docs/coordination/interfaces.md](../../docs/coordination/interfaces.md).

## Autonomie

L'équipe décide seule de tout ce qui reste dans son dossier. Ce qui change le travail d'une autre
équipe passe par `interfaces.md` ; un choix structurant passe par un ADR `Proposé`.
Voir [orchestration.md](../../docs/coordination/orchestration.md).
