# ADR-0001 — Monolithe modulaire dans un monorepo

- **Statut** : Accepté
- **Date** : 2026-10-27
- **Proposé par** : chef d'orchestre (cadre de travail)
- **Équipes impactées** : toutes

## Contexte

Une vingtaine d'équipes d'étudiants développent une seule plateforme sur un semestre. Elles n'ont ni
le temps ni l'expérience pour exploiter un système distribué.

## Options envisagées

1. **Microservices** — indépendance de déploiement, mais exploitation, observabilité et cohérence
   des données hors de portée cette année.
2. **Monolithe modulaire** — un seul système à déployer, des modules aux frontières strictes.

## Décision

Monolithe modulaire dans un seul dépôt : `platform/` pour le socle (P1–P3), `modules/<module>/` pour
chaque module métier. Microservices, Kubernetes et bus d'événements sont exclus cette année.

## Conséquences

- Un module n'accède jamais au code ni aux tables d'un autre ; il passe par son API publique.
- Un schéma PostgreSQL par module.
- Toute nouvelle brique d'infrastructure doit être justifiée par un ADR.
