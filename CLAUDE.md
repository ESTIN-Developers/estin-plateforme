# Règles pour toute session Claude sur ce dépôt

Ce dépôt est partagé par plusieurs équipes, humaines et sessions Claude. Le chef d'orchestre
(@dalil) coordonne ; les équipes sont autonomes dans leur périmètre.

## Avant de travailler

- Identifier votre équipe et lire sa charte : `platform/identity/README.md` (P1),
  `platform/core-data/README.md` (P2), `platform/shell/README.md` (P3).
- Lire `docs/cadre-de-travail.md` et `docs/coordination/orchestration.md`.

## Périmètre

- N'écrire que dans le dossier de votre équipe. Exceptions : vos lignes dans
  `docs/coordination/interfaces.md`, et un nouvel ADR en statut `Proposé` dans `docs/adr/`.
- Besoin d'un changement chez une autre équipe : l'écrire dans `docs/coordination/interfaces.md`
  (colonne « Demande »), ne jamais modifier son code.
- Ne pas modifier un ADR `Accepté`. Ne pas passer soi-même un ADR en `Accepté` : c'est le rôle du
  comité et du chef d'orchestre.

## Stack

La stack technique n'est pas encore choisie (voir `docs/adr/0002-stack-technique.md`).
Tant qu'elle ne l'est pas, ne produire que des livrables indépendants de la stack : contrats
OpenAPI 3.1, schémas JSON, configurations Keycloak, données fictives (JSON/CSV), diagrammes,
documentation, ADR.

## Conventions

- Tout en français (documents, interface, messages d'erreur). Les identifiants de code restent en anglais.
- Commits au format Conventional Commits (`feat:`, `fix:`, `docs:`…), préfixés par le périmètre :
  `feat(identity): …`, `docs(core-data): …`.
- API : REST, préfixe `/api/v1/<module>/…`, JSON, erreurs au format commun
  `{ "code": "...", "message": "...", "detail": ... }`.
- Données : uniquement fictives (loi 18-07). Aucune donnée réelle d'étudiant ou d'enseignant.
- Toute évolution du socle s'accompagne d'une note de version et d'un exemple d'utilisation
  pour les équipes métier.
