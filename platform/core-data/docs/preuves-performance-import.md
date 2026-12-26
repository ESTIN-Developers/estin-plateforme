# Preuves de performance — Import CSV étudiants (Lot 2)

Ce document fournit les commandes **à exécuter localement** pour produire les preuves demandées
(EXPLAIN ANALYZE avant/après + temps d'import 1000 lignes). Aucune exécution destructive n'a été
faite automatiquement par l'agent ; la base n'était pas joignable lors de la validation.

## Prérequis

- PostgreSQL accessible (`DATABASE_URL=postgresql://estin:estin-dev@localhost:5432/estin?schema=core_data`)
- Base migrée + seedée :
  ```powershell
  pnpm --filter @estin/core-data-api db:setup
  ```
- Client `psql` disponible (ou exécuter les SQL via un client équivalent).

## Index concernés (migration `20261219090000_import_students`)

- `core_data.students_entry_year_idx` sur `students(entry_year)`
- `core_data.enrollments_academic_year_id_status_idx` sur `enrollments(academic_year_id, status)`
- `core_data.teachers_active_idx` sur `teachers(active)`
- `core_data.rooms_active_idx` sur `rooms(active)`
- `core_data.import_jobs_created_at_idx` sur `import_jobs(created_at)`

## Protocole EXPLAIN ANALYZE (avant / après)

> Le « avant » se mesure en supprimant l'index ciblé, puis le « après » après recréation.
> Les commandes DROP/CREATE sont **additives/réversibles** (on recrée le même index). Ne pas
> modifier les migrations existantes.

### Requête 1 — étudiants par `entry_year` (liste / filtre)

Avant (sans index) :
```powershell
psql "$env:DATABASE_URL" -c "DROP INDEX IF EXISTS core_data.students_entry_year_idx;"
psql "$env:DATABASE_URL" -c "EXPLAIN ANALYZE SELECT id, registration_number, last_name, first_name, entry_year FROM core_data.students WHERE entry_year = 2024 ORDER BY last_name ASC, id ASC LIMIT 20 OFFSET 0;"
```

Après (avec index) :
```powershell
psql "$env:DATABASE_URL" -c "CREATE INDEX IF NOT EXISTS students_entry_year_idx ON core_data.students(entry_year);"
psql "$env:DATABASE_URL" -c "ANALYZE core_data.students;"
psql "$env:DATABASE_URL" -c "EXPLAIN ANALYZE SELECT id, registration_number, last_name, first_name, entry_year FROM core_data.students WHERE entry_year = 2024 ORDER BY last_name ASC, id ASC LIMIT 20 OFFSET 0;"
```

### Requête 2 — inscriptions par `academic_year_id` + `status` (liste cohortes/inscriptions)

Avant (sans index) :
```powershell
psql "$env:DATABASE_URL" -c "DROP INDEX IF EXISTS core_data.enrollments_academic_year_id_status_idx;"
psql "$env:DATABASE_URL" -c "EXPLAIN ANALYZE SELECT student_id, academic_year_id, cohort_id, group_id, status FROM core_data.enrollments WHERE academic_year_id = 'au-2026-2027' AND status = 'enrolled' ORDER BY cohort_id ASC, student_id ASC LIMIT 50 OFFSET 0;"
```

Après (avec index) :
```powershell
psql "$env:DATABASE_URL" -c "CREATE INDEX IF NOT EXISTS enrollments_academic_year_id_status_idx ON core_data.enrollments(academic_year_id, status);"
psql "$env:DATABASE_URL" -c "ANALYZE core_data.enrollments;"
psql "$env:DATABASE_URL" -c "EXPLAIN ANALYZE SELECT student_id, academic_year_id, cohort_id, group_id, status FROM core_data.enrollments WHERE academic_year_id = 'au-2026-2027' AND status = 'enrolled' ORDER BY cohort_id ASC, student_id ASC LIMIT 50 OFFSET 0;"
```

## Résultats à remplir

| Requête | Avant (temps / plan) | Après (temps / plan) | Commentaire |
|---|---|---|---|
| Students par `entry_year = 2024` (ORDER BY last_name,id LIMIT 20) | _à remplir_ | _à remplir_ | Seq Scan attendu avant, Bitmap/Index Scan possible après (selon volume) |
| Enrollments par `academic_year_id='au-2026-2027' AND status='enrolled'` (LIMIT 50) | _à remplir_ | _à remplir_ | Seq Scan attendu avant, Index Scan attendu après |

> Sur le petit jeu seed (106 étudiants / 106 inscriptions), le planificateur peut garder un Seq Scan ;
> noter quand même les temps et le plan. La preuve de l'index est structurelle + le gain est plus
> visible sur volume (ex. 1000 lignes importées).

## Temps d'import 1000 lignes

La suite d'intégration contient un smoke test qui importe `platform/core-data/data/fixtures/import/students-1000.csv`
et affiche le temps :

```powershell
# Exécuter le test d'intégration import (DB requise)
pnpm --filter @estin/core-data-api exec vitest run src/imports/imports.integration.spec.ts
```

Repérer la ligne de log :
```text
[import-1000] elapsedMs=<N>
```

Commande PowerShell pour filtrer le log si sortie sauvegardée :
```powershell
pnpm --filter @estin/core-data-api exec vitest run src/imports/imports.integration.spec.ts 2>&1 | Tee-Object -FilePath import-1000.log
Select-String -Path import-1000.log -Pattern '\[import-1000\] elapsedMs='
```

## Mesure réelle (à compléter par l'exécutant)

- Date :
- Machine / DB :
- `[import-1000] elapsedMs=` :
- Remarques :
