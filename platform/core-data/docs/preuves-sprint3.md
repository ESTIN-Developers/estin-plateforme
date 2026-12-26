# Preuves du Sprint 3 - P2 Noyau de données, lot 1 (pilotage et contrat v1.0.0)

- **Date des mesures** : 22 décembre 2026, poste de P2, PostgreSQL 17 local (base `estin_s4`, migrée et peuplée par `db:setup`).
- **Branche** : `feature/sprint3-p2-lot1`.
- **Périmètre** : contrat v1.0.0 final, intégration de l'import CSV (lot 2), démonstration, documentation.
- **Hors périmètre livré au lot 1** : notifications in-app et fichiers, réintégrés et implémentés ensuite par le lot 3 (PR #53) et le service de fichiers (PR #54).

## 1. Contrat v1.0.0

| Contrôle | Résultat |
|---|---|
| Redocly, source `contracts/source/referentiel.openapi.yaml` | 0 erreur, 0 avertissement |
| Redocly, contrat publié `contracts/referentiel.openapi.yaml` | 0 erreur, 0 avertissement |
| Tests de contrat (`@estin/core-data-contracts test`) | 30 / 30 verts |

Contenu : 12 opérations de lecture v0.2.0 inchangées, écritures du lot 1 (`POST`/`PATCH` étudiants, enseignants, salles, réservés à `administration`), import CSV (`POST /imports/students`, `GET /imports/{importId}`, réservés à `administration`), opérations fichiers (`POST /files`, `GET /files/{fileId}`, `GET /files/{fileId}/content`, `DELETE /files/{fileId}`) et notifications, réintégrées et implémentées par le lot 3 (PR #53) et le service de fichiers (PR #54).

## 2. Tableau endpoint → tests

| Opération | Rôles | Tests (fichier, bloc) | Résultat |
|---|---|---|---|
| `GET` départements, années, promotions, salles, enseignants, étudiants (liste et détail, 12 opérations) | tous les rôles selon le contrat | `app.integration.spec.ts`, « départements et années universitaires », « lecture », 13 réponses golden | verts |
| Authentification et rôles | - | `app.integration.spec.ts`, « authentification et rôles » (401, 403) | verts |
| `POST` / `PATCH` `/students` | administration | `app.integration.spec.ts`, « écriture (contrat v1.0.0) » | verts |
| `POST` / `PATCH` `/teachers` | administration | idem | verts |
| `POST` / `PATCH` `/rooms` | administration | idem | verts |
| `POST /imports/students` (dry-run, partial, atomic) | administration | `imports/imports.integration.spec.ts` (9 tests), `app.integration.spec.ts`, « imports CSV » | verts |
| `GET /imports/{importId}` | administration | `imports/imports.integration.spec.ts` (404), `app.integration.spec.ts` | verts |
| Analyse du CSV (BOM, guillemets, séparateur, en-têtes) | - | `imports/csv.spec.ts` (7 tests) | verts |

**Total API** : 146 tests verts sur 6 fichiers (`pnpm --filter @estin/core-data-api test`, 22 décembre 2026).

## 3. Démonstration rejouée

Script : `platform/core-data/api/scripts/demo-sprint2.mjs` (appelé par `platform/core-data/scripts/demo-sprint2.ps1`).

| Exécution | Vérifications | Erreurs écrites sur la sortie d'erreur | Fin |
|---|---|---|---|
| 1 | toutes satisfaites | 0 | « Démonstration terminée » |
| 2 | toutes satisfaites | 0 | « Démonstration terminée » |

Correction faite pendant ce contrôle : l'appel « dry-run » de la démo ne passait pas `dryRun=true`. Depuis la version 0.5.0, le défaut est `dryRun=false` (application), donc la démo appliquait réellement l'import. Corrigé en `?dryRun=true&fileName=…`.

Le code de sortie de `node` n'était pas capturé par le lanceur PowerShell ; la preuve repose sur la ligne de fin et l'absence de toute erreur sur la sortie d'erreur.

## 4. Performance

### 4.1 Import de 1 000 lignes

| Test | Durée mesurée |
|---|---|
| `app.integration.spec.ts` : « importe 1 000 lignes en moins de 10 s » | 1 496 ms |
| `imports/imports.integration.spec.ts` : « importe un fichier de 1 000 lignes (performance smoke) » | 1 470 ms |

Seuil : 10 s. Mesure dans les tests (vitest, rapport verbeux), sur une base peuplée par `db:setup`.

### 4.2 `EXPLAIN ANALYZE` avant / après index

Requête 1 : `students` filtré par `entry_year`, tri `last_name, id`, `LIMIT 20`.
Requête 2 : `enrollments` filtré par `academic_year_id` et `status`, tri `cohort_id, student_id`, `LIMIT 50`.

| Requête | Sans index | Avec index | Plan |
|---|---|---|---|
| 1 (`students`) | 0,252 ms | 0,051 ms | Seq Scan dans les deux cas |
| 2 (`enrollments`) | 0,058 ms | 0,061 ms | Seq Scan dans les deux cas |

**Lecture honnête** : la base de démonstration ne contient que 24 étudiants et 93 inscriptions utiles. Le planificateur garde un Seq Scan dans les deux cas, donc ce jeu ne démontre pas le gain des index. Le gain devra être mesuré sur un volume plus grand (plusieurs milliers d'étudiants). Les index restent créés par la migration `20261219090000_import_students`.

## 5. Limites connues

- Les notifications et fichiers ont été réintégrés et implémentés après le lot 1 par le lot 3 (PR #53) et le service de fichiers (PR #54).
- L'image Docker n'est pas encore vérifiée : le build a réussi et le conteneur répond en 200 sur la route de santé, mais l'intégration dans l'API hôte reste à faire par P3 (voir `integration-p3.md`).
- Le gain des index n'est pas mesurable sur ce volume (voir 4.2).
- Les codes d'erreur d'import suivent l'énumération `FieldRule` de l'équipe 2 ; les codes détaillés de la version précédente (`COHORT_NOT_FOUND`, `DUPLICATE_IN_FILE`, `INCOMPLETE_ROW`) ne sont plus émis.
