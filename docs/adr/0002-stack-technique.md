# ADR-0002 — Stack technique

- **Statut** : Proposé — à trancher au comité d'architecture (Sprint 0)
- **Date** : 2026-10-29
- **Proposé par** : chef d'orchestre
- **Équipes impactées** : toutes

## Contexte

Le cadre de travail propose une stack de référence « à confirmer ». Le choix est fait une fois au
Sprint 0 et ne change plus de l'année. Le gabarit de module et la CI (P3) en dépendent ; les contrats
OpenAPI, les rôles, le format du JWT et les données fictives n'en dépendent pas et avancent en parallèle.

## Options envisagées

1. **Next.js + NestJS (tout TypeScript)**, PostgreSQL + Prisma, Keycloak, Docker, GitHub Actions —
   une seule langue et une seule chaîne d'outils pour 20 équipes.
2. **Next.js + FastAPI**, PostgreSQL (SQLAlchemy ou Prisma Client Python), Keycloak, Docker,
   GitHub Actions — Python côté serveur, deux chaînes d'outils.

Points à trancher aussi : GitHub ou GitLab ; gestionnaire de paquets et outil de monorepo.

## Décision

À compléter par le comité.

## Conséquences

À compléter. P3 ne démarre le gabarit de module et la CI qu'une fois cet ADR `Accepté`.
