# Rapport de conformité — Lot 3 (Sprint 2)

> **Périmètre** : contrat v1.0.0 (lectures v0.2.0 + écritures lot 1 + import lot 2 + notifications
> et fichiers lot 3), rôles, erreurs, champs sensibles, non-régression.
> **Méthode** : tests d'intégration sur PostgreSQL peuplé (`pnpm --filter @estin/core-data-api db:setup`),
> validation AJV de chaque réponse contre `contracts/source/referentiel.openapi.yaml`, validation des
> erreurs contre `platform/shell/errors/error.schema.json`.

## 1. Synthèse

| Indicateur | Valeur |
|---|---|
| Contrat | v1.0.0, additif, linté (`pnpm --filter @estin/core-data-contracts lint`) |
| Opérations avec `x-estin-roles` | toutes |
| Tests existants (non-régression) | 143 (13 golden inclus) |
| Tests ajoutés (lot 3) | 27 |
| Champs sensibles (`birthDate`, `birthPlace`) | absents pour `teacher`/`department-head` |

> Les lignes « Résultat » sont renseignées après l'exécution complète (`pnpm nx test`). Un écart est
> un **incident** signalé au lot 1, jamais une correction silencieuse d'un test.

## 2. Matrice endpoint × rôle × cas

### 2.1 Notifications in-app

| Endpoint | Rôle | Cas | Statut attendu | Résultat |
|---|---|---|---|---|
| `GET /notifications` | sans jeton | appel anonyme | `401 AUTH_TOKEN_MISSING` | |
| `GET /notifications` | `student` (les siennes) | liste isolée | `200` page | |
| `GET /notifications` | `teacher`, `department-head`, `administration` | liste isolée | `200` page | |
| `POST /notifications` | `student` | envoi interdit | `403 AUTH_FORBIDDEN` | |
| `POST /notifications` | `administration` | tout destinataire | `201` | |
| `POST /notifications` | `teacher` (même département) | destinataire du département | `201` | |
| `POST /notifications` | `teacher` (autre département) | hors périmètre | `403 AUTH_FORBIDDEN` | |
| `POST /notifications` | `department-head` | destinataire du département | `201` | |
| `POST /notifications` | `administration` | destinataire inconnu | `422 VALIDATION_FAILED` | |
| `POST /notifications` | `administration` | corps incomplet | `422` + `detail.fields[]` | |
| `PATCH /notifications/{id}/read` | destinataire | marquage (idempotent) | `200` | |
| `PATCH /notifications/{id}/read` | non-destinataire | notification d'un autre | `404` | |
| `PATCH /notifications/{id}/read` | destinataire | identifiant inconnu | `404` | |

### 2.2 Fichiers

| Endpoint | Rôle | Cas | Statut attendu | Résultat |
|---|---|---|---|---|
| `POST /files` | `student` | dépôt valide | `201` + `Location` | |
| `POST /files` | `student` | type MIME non autorisé | `422 VALIDATION_FAILED` | |
| `POST /files` | `student` | taille > 5 Mo | `422` + `detail.fields[]` | |
| `POST /files` | `student` | nom `../` (traversée) | `201`, nom nettoyé | |
| `GET /files/{id}` | propriétaire | métadonnées | `200` | |
| `GET /files/{id}` | `administration` | fichier d'un autre | `200` | |
| `GET /files/{id}` | autre compte | hors portée | `403 AUTH_FORBIDDEN` | |
| `GET /files/{id}/content` | propriétaire | aller-retour binaire | `200` | |
| `GET /files/{id}/content` | autre compte | hors portée | `403 AUTH_FORBIDDEN` | |
| `DELETE /files/{id}` | propriétaire | suppression logique | `204` puis `404` | |
| `DELETE /files/{id}` | autre compte | hors portée | `403 AUTH_FORBIDDEN` | |
| `GET /files/fil-9999` | propriétaire | identifiant inconnu | `404` | |

### 2.3 Écritures et import (vérification du lot 1 et du lot 2)

| Endpoint | Cas | Statut attendu | Résultat |
|---|---|---|---|
| `POST /students` | sans jeton | `401` | |
| `POST /students` | `student` / `teacher` / `department-head` | `403` | |
| `POST /students` | corps invalide | `422` + `detail.fields[]` | |
| `PATCH /students/{id}` | identifiant inconnu | `404` | |
| `POST /students` | matricule en doublon | `409` | |
| `POST /students` | création + relecture `GET` | `201` puis `200` | |
| `POST /students` | transaction étudiant + inscription | aucun orphelin | |
| `POST /imports/students` | non-admin | `403` | |
| `POST /imports/students` | dry-run | pas d'écriture | |
| `POST /imports/students` | apply + idempotence | rejouable sans doublon | |
| `GET /imports/{id}` | identifiant inconnu | `404` | |

### 2.4 Champs sensibles (loi 18-07)

| Champ | `teacher` | `department-head` | `administration` | étudiant lui-même |
|---|---|---|---|---|
| `birthDate` | absent | absent | présent | présent |
| `birthPlace` | absent | absent | présent | présent |
| après une écriture | toujours absent | toujours absent | présent | présent |

## 3. Non-régression

- Les **13 réponses golden** (`api/test/golden/`) restent identiques.
- Les **143 tests** existants (70 du service + 44 d'écriture + 13 d'import + 16 du parseur) passent.
- `pnpm nx lint @estin/core-data-api` et `pnpm nx build @estin/core-data-api` sont verts.
- `pnpm --filter @estin/core-data-contracts lint` et `test` sont verts.

## 4. Preuves

Les sorties terminal des cas principaux (captures) et le détail des exécutions sont joints à la
démonstration. Commandes :

```powershell
pnpm --filter @estin/core-data-api db:setup
pnpm nx test @estin/core-data-api --skip-nx-cache
pnpm nx lint @estin/core-data-api --skip-nx-cache
pnpm nx build @estin/core-data-api --skip-nx-cache
pnpm --filter @estin/core-data-contracts lint
```
