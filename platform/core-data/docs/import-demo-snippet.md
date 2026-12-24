# Snippet démo (Lot 1) — import CSV étudiants

À intégrer dans le script de démo P2 (ne pas modifier `scripts/demo-sprint2.*`).

```powershell
# Import CSV — dry-run puis application (rôle administration)
$csv = Get-Content -Raw platform/core-data/data/fixtures/import/students-valid.csv

# 1) Dry-run : aucune écriture en base
Invoke-RestMethod -Method Post `
  -Uri "http://localhost:3333/api/v1/core-data/imports/students?dryRun=true&mode=partial&fileName=students-valid.csv" `
  -Headers @{ Authorization = "Bearer $tokenAdmin"; 'Content-Type' = 'text/csv' } `
  -Body $csv

# 2) Application réelle (mode partial)
$report = Invoke-RestMethod -Method Post `
  -Uri "http://localhost:3333/api/v1/core-data/imports/students?dryRun=false&mode=partial&fileName=students-valid.csv" `
  -Headers @{ Authorization = "Bearer $tokenAdmin"; 'Content-Type' = 'text/csv' } `
  -Body $csv
$report

# 3) Relecture du rapport
Invoke-RestMethod -Method Get `
  -Uri "http://localhost:3333/api/v1/core-data/imports/$($report.data.id)" `
  -Headers @{ Authorization = "Bearer $tokenAdmin" }

# 4) Cas erreurs (rapport ligne par ligne, aucune écriture en atomic)
$bad = Get-Content -Raw platform/core-data/data/fixtures/import/students-invalid.csv
Invoke-RestMethod -Method Post `
  -Uri "http://localhost:3333/api/v1/core-data/imports/students?dryRun=false&mode=atomic&fileName=students-invalid.csv" `
  -Headers @{ Authorization = "Bearer $tokenAdmin"; 'Content-Type' = 'text/csv' } `
  -Body $bad
```

Résultat attendu (dry-run) : `status=validated`, `createdRows/updatedRows` calculés, `errorCount=0`, aucun changement dans `students/enrollments`.
Résultat attendu (atomic + erreurs) : `status=failed`, `createdRows=0`, `skippedRows=totalRows`, erreurs avec `line/column/code/message`.
