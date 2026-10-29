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

## Organisation du dossier

| Chemin | Contenu |
|---|---|
| `contracts/` | Contrats OpenAPI du noyau et configuration du linter |
| `data/` | Jeu de données fictives (JSON), **généré** : ne pas éditer à la main |
| `mock/` | Maquettes (Prism, serveur alimenté par les données) et jetons de test |
| `scripts/` | Génération et vérification des données, vérification de conformité au contrat |
| `docs/` | Modèle de données, convention d'identifiants |
| `NOTES-DE-VERSION.md` | Notes de version et exemples d'utilisation pour les équipes métier |

Démarrage rapide : `node platform/core-data/mock/server.mjs`, puis
`curl -H "Authorization: Bearer dev" http://localhost:4011/api/v1/core-data/students`.

Décision structurante proposée : [ADR-0004 — Identifiants et forme de l'API du référentiel](../../docs/adr/0004-identifiants-referentiel.md) (`Proposé`).

## Interfaces

- **Fournit** : contrat et mock du référentiel, données fictives (identifiants partagés avec les comptes de test P1).
- **Attend** : format du JWT et rôles de P1 (pour la sécurité du contrat) ; schéma du format d'erreur commun de P3.
  En attendant : bearer JWT générique, rôles proposés `student`, `teacher`, `administration`,
  `department_head`, schéma `Error` local dans le contrat.

Les accords se notent dans [docs/coordination/interfaces.md](../../docs/coordination/interfaces.md).

## Autonomie

L'équipe décide seule de tout ce qui reste dans son dossier. Ce qui change le travail d'une autre
équipe passe par `interfaces.md` ; un choix structurant passe par un ADR `Proposé`.
Voir [orchestration.md](../../docs/coordination/orchestration.md).
