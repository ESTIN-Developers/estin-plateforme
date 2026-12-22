#Requires -Version 5.1
<#
.SYNOPSIS
    Démonstration rejouable du Sprint 2 — P2 Noyau de données (lot 1 : API d'écriture, contrat v1.0.0).

.DESCRIPTION
    Compile le service puis exécute le scénario local :
    création d'un étudiant (+ inscription), d'un enseignant et d'une salle, relecture par rôle,
    erreurs 401/403/404/409/422, nettoyage des données de démonstration.
    Le script démarre le service en mémoire avec un émetteur de jetons de test local :
    aucun Keycloak n'est nécessaire. PostgreSQL doit être migré et peuplé (db:setup).

.PARAMETER DatabaseUrl
    Chaîne de connexion PostgreSQL du schéma core_data. Par défaut : $env:DATABASE_URL,
    sinon la base du Docker Compose de P3.

.EXAMPLE
    .\platform\core-data\scripts\demo-sprint2.ps1
    .\platform\core-data\scripts\demo-sprint2.ps1 -DatabaseUrl 'postgresql://postgres:postgres@localhost:51218/template1?sslmode=disable&schema=core_data'
#>
param(
    [string]$DatabaseUrl = $env:DATABASE_URL
)

$ErrorActionPreference = 'Stop'

$coreData = Split-Path -Parent $PSScriptRoot          # platform/core-data
$repo = Split-Path -Parent (Split-Path -Parent $coreData)
$api = Join-Path $coreData 'api'
$demoScript = Join-Path $api 'scripts\demo-sprint2.mjs'

if (-not $DatabaseUrl) {
    $DatabaseUrl = 'postgresql://estin:estin-dev@localhost:5432/estin?schema=core_data'
}
$env:DATABASE_URL = $DatabaseUrl

Write-Host 'Compilation du service (@estin/core-data-api)...'
Push-Location $repo
try {
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $buildLog = & pnpm --filter @estin/core-data-api build 2>&1 | Out-String
        $buildCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previous
    }
} finally {
    Pop-Location
}
if ($buildCode -ne 0) {
    Write-Host $buildLog
    Write-Error 'La compilation du service a échoué.'
    exit 1
}

Write-Host 'Exécution du scénario de démonstration...'
& node $demoScript
if ($LASTEXITCODE -ne 0) {
    Write-Error 'La démonstration a échoué.'
    exit 1
}
exit 0
