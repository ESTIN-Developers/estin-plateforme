# Plateforme intégrée ESTIN

Monorepo de la plateforme intégrée de l'ESTIN, développée dans le cadre du module Scrum
par une vingtaine d'équipes.

- **3 équipes plateforme** (l'équipe d'intégration) construisent le socle commun.
- **17 équipes métier** (stages, PFE, scolarité, emploi du temps…) y branchent leurs modules.

Architecture : **monolithe modulaire**, un seul dépôt, des modules aux frontières strictes.

## Où est quoi

| Dossier | Propriétaire | Contenu |
|---|---|---|
| `platform/identity/` | **P1 — Identité et accès** | SSO (Keycloak), rôles et permissions, passerelle d'API, bibliothèque de vérification des jetons |
| `platform/core-data/` | **P2 — Noyau de données** | Référentiels partagés, notifications, stockage de fichiers |
| `platform/shell/` | **P3 — Coque et DevOps** | Application hôte, design system, gabarit de module, CI/CD, staging |
| `modules/<module>/` | Équipe métier concernée | Un dossier par module métier |
| `docs/adr/` | Comité d'architecture | Décisions d'architecture (une page par décision) |
| `docs/coordination/` | Chef d'orchestre + Scrum Masters | Interfaces entre équipes, journal du Scrum of Scrums |

## Par où commencer

1. Lire le [cadre de travail](docs/cadre-de-travail.md) et les [règles d'orchestration](docs/coordination/orchestration.md).
2. Équipe plateforme : lire la charte de votre équipe (`platform/<équipe>/README.md`).
3. Équipe métier : lire [modules/README.md](modules/README.md). Pour tout besoin envers le socle,
   ouvrir un ticket `platform-request`.

## Règles d'or

1. Le contrat d'abord, le code ensuite.
2. Simple et stable plutôt que complet et fragile.
3. Les équipes métier sont vos clients : leur blocage est votre priorité.
4. Rien n'existe tant que ce n'est pas sur staging.
5. Toute décision structurante est écrite dans un ADR.
