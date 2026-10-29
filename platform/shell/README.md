# P3 — Coque et DevOps

Charte de l'équipe. L'équipe la tient à jour elle-même.

## Mission

Qu'une équipe métier puisse **cloner un gabarit, le brancher dans la coque et le voir sur staging**
le jour même. P3 est aussi la gardienne de la Definition of Done : tout ce qui peut être vérifié
automatiquement l'est dans la CI.

## Périmètre exclusif

`platform/shell/` : application hôte (menu, mise en page, navigation entre modules), design system,
gabarit de module, pipeline CI/CD, environnements (dont staging). Clients : toutes les équipes.
P3 est aussi responsable de la structure du monorepo, de la configuration racine (`package.json`,
`pnpm-workspace.yaml`, `nx.json`, `tsconfig.base.json`) et de `.github/`.

## Livrables du Sprint 0

- [ ] Structure du monorepo documentée (conventions de dossiers, nommage des modules)
- [ ] Schéma JSON du format d'erreur commun `{ code, message, detail }`
- [ ] Guide d'intégration d'un module (README pas à pas)
- [ ] Spécification des premiers composants du design system : boutons, formulaires, tableaux, mise en page
- [ ] Espace de travail pnpm + Nx à la racine, avec `enforce-module-boundaries`
- [ ] Coque Next.js et application NestJS hôtes (guard global « fermé par défaut »)
- [ ] Gabarit de module (frontend et backend) avec exemple « Hello module »
- [ ] Pipeline CI minimal : lint, tests, build à chaque PR (GitHub Actions)
- [ ] `docker-compose` de développement (PostgreSQL, Keycloak, Caddy)

## Interfaces

- **Fournit** : gabarit, CI, guide d'intégration, design system, format d'erreur (à toutes les équipes).
- **Attend** : règles de routage et format du JWT de P1 ; URL et contrat du mock de P2 (pour le guide).

Les accords se notent dans [docs/coordination/interfaces.md](../../docs/coordination/interfaces.md).

## Autonomie

L'équipe décide seule de tout ce qui reste dans son dossier. Ce qui change le travail d'une autre
équipe passe par `interfaces.md` ; un choix structurant passe par un ADR `Proposé`.
Voir [orchestration.md](../../docs/coordination/orchestration.md).
