# Décisions d'architecture (ADR)

Une page par décision structurante, numérotée (`NNNN-titre-court.md`), à partir de [0000-modele.md](0000-modele.md).

Cycle de vie : `Proposé` → `Accepté` ou `Rejeté` → éventuellement `Remplacé par ADR-NNNN`.

- N'importe quelle équipe peut proposer un ADR (statut `Proposé`).
- Le comité d'architecture en discute ; le chef d'orchestre le passe en `Accepté`.
- Un ADR accepté ne se modifie plus : on en écrit un nouveau qui le remplace.

| N° | Titre | Statut |
|---|---|---|
| [0001](0001-monolithe-modulaire.md) | Monolithe modulaire dans un monorepo | Accepté |
| [0002](0002-stack-technique.md) | Stack technique (TypeScript, NestJS, Next.js, Nx) | Accepté |
| [0003](0003-claims-du-jeton.md) | Claims du jeton d'accès (P1) | Proposé |
| [0004](0004-identifiants-referentiel.md) | Identifiants et forme de l'API du référentiel (P2) | Proposé |
| [0005](0005-connexion-coque-oidc.md) | Connexion : OIDC côté serveur de la coque, comptes @estin.dz (P1) | Proposé |
| [0006](0006-gestion-des-comptes.md) | Gestion des comptes : Keycloak seule source, API P1 par compte de service | Proposé |
| [0007](0007-service-referentiel.md) | Service du référentiel adossé à PostgreSQL (P2) | Proposé |
| [0008](0008-api-ecriture-referentiel.md) | API d'écriture du référentiel (P2) | Proposé |
| [0009](0009-import-csv-etudiants.md) | Import CSV des étudiants (P2) | Proposé |
| [0010](0010-double-authentification.md) | Double authentification : TOTP natif Keycloak pour les rôles sensibles (P1) | Proposé |
| [0011](0011-notifications-fichiers.md) | Notifications in-app et fichiers du noyau de données (P2) | Proposé |
| [0012](0012-politique-sauvegarde-postgresql.md) | Politique de sauvegarde PostgreSQL (P2) | Proposé |
| [0013](0013-deploiement-staging.md) | Déploiement de staging (Docker, GHCR, Caddy) | Proposé |
