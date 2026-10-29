# ADR-0002 — Stack technique

- **Statut** : Accepté
- **Date** : 2026-10-29
- **Proposé par** : chef d'orchestre
- **Validé par** : @dalil (chef d'orchestre)
- **Équipes impactées** : toutes

## Contexte

Le cadre de travail proposait une stack de référence « à confirmer ». Le choix est fait une fois au
Sprint 0 et ne change plus de l'année. Le critère principal : permettre à une vingtaine d'équipes
d'étudiants de travailler en parallèle pendant un semestre sans se bloquer, avec un minimum
d'infrastructure à exploiter.

## Options envisagées

1. **Tout TypeScript : Next.js + NestJS**, PostgreSQL + Prisma, Keycloak, Docker, GitHub Actions —
   une seule langue et une seule chaîne d'outils pour 20 équipes.
2. **Next.js + FastAPI** — Python côté serveur, deux chaînes d'outils, perte de la vérification
   automatique des frontières côté backend.

## Décision

Option 1, tout en TypeScript :

| Couche | Choix |
|---|---|
| Langage | TypeScript partout, Node.js LTS |
| Backend | NestJS : un module NestJS par module métier ; guard global « fermé par défaut » + `@Roles(...)` |
| Frontend | Next.js (App Router), **une seule application hôte** (la coque de P3) ; chaque module apporte ses pages |
| Monorepo | pnpm workspaces + Nx ; règle `enforce-module-boundaries` active en CI |
| Contrats | OpenAPI 3.1 ; types générés (`openapi-typescript`) ; mocks Prism |
| Base de données | PostgreSQL + Prisma, un schéma PostgreSQL par module |
| Identité | Keycloak (jetons vérifiés par une bibliothèque fournie par P1) |
| Passerelle | Caddy (reverse proxy) + guard NestJS ; pas de produit de passerelle dédié |
| Tests | Vitest (unitaires), Supertest (intégration par endpoint), Playwright (parcours de démo staging) |
| CI/CD | GitHub Actions |
| Staging | Une VM, Docker Compose (application + PostgreSQL + Keycloak + Caddy) |

Les versions exactes sont fixées par P3 dans les fichiers du dépôt (`package.json`, `.nvmrc`) au Sprint 0.

## Conséquences

- P3 initialise l'espace de travail Nx/pnpm à la racine et en reste propriétaire : `package.json`,
  `pnpm-workspace.yaml`, `nx.json`, `tsconfig.base.json`, `.github/workflows/`.
- Chaque paquet a son propre `package.json`, nommé `@estin/<périmètre>-<nom>`
  (ex. `@estin/identity-auth`, `@estin/core-data-contracts`), et vit dans le dossier de son équipe.
- Les frontières entre modules sont vérifiées par le lint en CI, plus seulement par la revue.
- Chaque module ne migre que son propre schéma ; la CI vérifie que les migrations s'appliquent sur une base vide.
- Microservices, Kubernetes et bus d'événements restent exclus (ADR-0001).
