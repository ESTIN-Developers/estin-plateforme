# Wrapper PowerShell (Windows) pour les scripts de sauvegarde/restauration PostgreSQL.
#
# Exécute backup.sh ou restore.sh dans un conteneur éphémère postgres:18.6, sans dépendance
# supplémentaire sur le poste (Docker Desktop requis). Les valeurs sensibles (DATABASE_URL,
# TARGET_DATABASE_URL, webhook) sont transmises par variables d'environnement, jamais en
# arguments de ligne de commande.
#
# Exemples :
#   .\backup.ps1 -BackupDir D:\sauvegardes-estin `
#       -DatabaseUrl 'postgresql://estin:estin-dev@localhost:5432/estin?schema=core_data'
#   .\backup.ps1 -Action restore -BackupDir D:\sauvegardes-estin `
#       -DumpFile D:\sauvegardes-estin\core_data\core_data_20261222-020000.dump.enc `
#       -TargetDatabaseUrl 'postgresql://estin:estin-dev@localhost:55432/estin_restore?schema=core_data'

[CmdletBinding()]
param(
  [ValidateSet('backup', 'restore')]
  [string]$Action = 'backup',
  [string]$DatabaseUrl = $env:DATABASE_URL,
  [string]$TargetDatabaseUrl = $env:TARGET_DATABASE_URL,
  [Parameter(Mandatory = $true)]
  [string]$BackupDir,
  [string]$Schemas = 'core_data',
  [int]$RetentionDaily = 7,
  [int]$RetentionWeekly = 4,
  [string]$PassphraseFile = '',
  [string]$AlertWebhookUrl = '',
  [string]$DumpFile = '',
  [switch]$Force,
  [string]$Image = 'postgres:18.6'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Write-Error "Docker est introuvable : installez Docker Desktop ou exécutez les scripts .sh dans un environnement Linux."
  exit 1
}

if (-not (Test-Path -LiteralPath $BackupDir)) {
  New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null
}
$BackupDirFull = (Resolve-Path -LiteralPath $BackupDir).Path
$ScriptsDir = Split-Path -Parent $MyInvocation.MyCommand.Path

# Dans un conteneur Docker Desktop, localhost désigne le conteneur : on cible l'hôte.
function ConvertTo-ContainerUrl {
  param([string]$Url)
  if ([string]::IsNullOrWhiteSpace($Url)) { return $Url }
  return ($Url -replace '@localhost(?=[:/?])', '@host.docker.internal' `
    -replace '@127\.0\.0\.1(?=[:/?])', '@host.docker.internal')
}

$managedVars = @{}
$savedVars = @{}
function Set-ManagedEnv {
  param([string]$Name, [string]$Value)
  if (-not $savedVars.ContainsKey($Name)) {
    $savedVars[$Name] = [Environment]::GetEnvironmentVariable($Name, 'Process')
    $managedVars[$Name] = $true
  }
  [Environment]::SetEnvironmentVariable($Name, $Value, 'Process')
}

$dockerArgs = @(
  'run', '--rm',
  '--add-host=host.docker.internal:host-gateway',
  '--entrypoint', 'bash',
  '-v', "${ScriptsDir}:/scripts:ro",
  '-v', "${BackupDirFull}:/backup"
)

Set-ManagedEnv 'BACKUP_DIR' '/backup'
Set-ManagedEnv 'BACKUP_LOG_DIR' '/backup/logs'
Set-ManagedEnv 'BACKUP_SCHEMAS' $Schemas
Set-ManagedEnv 'BACKUP_RETENTION_DAILY' "$RetentionDaily"
Set-ManagedEnv 'BACKUP_RETENTION_WEEKLY' "$RetentionWeekly"
$dockerArgs += @(
  '-e', 'BACKUP_DIR', '-e', 'BACKUP_LOG_DIR', '-e', 'BACKUP_SCHEMAS',
  '-e', 'BACKUP_RETENTION_DAILY', '-e', 'BACKUP_RETENTION_WEEKLY'
)

if (-not [string]::IsNullOrWhiteSpace($AlertWebhookUrl)) {
  Set-ManagedEnv 'BACKUP_ALERT_WEBHOOK_URL' $AlertWebhookUrl
  $dockerArgs += @('-e', 'BACKUP_ALERT_WEBHOOK_URL')
}

if (-not [string]::IsNullOrWhiteSpace($PassphraseFile)) {
  $passFull = (Resolve-Path -LiteralPath $PassphraseFile).Path
  $dockerArgs += @('-v', "${passFull}:/run/secrets/backup_passphrase:ro")
  Set-ManagedEnv 'BACKUP_PASSPHRASE_FILE' '/run/secrets/backup_passphrase'
  $dockerArgs += @('-e', 'BACKUP_PASSPHRASE_FILE')
}

$scriptArgs = @()
if ($Action -eq 'backup') {
  if ([string]::IsNullOrWhiteSpace($DatabaseUrl)) {
    Write-Error 'DatabaseUrl (ou DATABASE_URL) est obligatoire pour une sauvegarde.'
    exit 1
  }
  Set-ManagedEnv 'DATABASE_URL' (ConvertTo-ContainerUrl $DatabaseUrl)
  $dockerArgs += @('-e', 'DATABASE_URL')
  $scriptArgs = @('/scripts/backup.sh')
} else {
  if ([string]::IsNullOrWhiteSpace($TargetDatabaseUrl)) {
    Write-Error 'TargetDatabaseUrl (ou TARGET_DATABASE_URL) est obligatoire pour une restauration.'
    exit 1
  }
  if ([string]::IsNullOrWhiteSpace($DumpFile)) {
    Write-Error 'DumpFile est obligatoire pour une restauration.'
    exit 1
  }
  if (-not (Test-Path -LiteralPath $DumpFile)) {
    Write-Error "Fichier de dump introuvable : $DumpFile"
    exit 1
  }
  $dumpFull = (Resolve-Path -LiteralPath $DumpFile).Path
  $dumpDir = Split-Path -Parent $dumpFull
  $dumpName = Split-Path -Leaf $dumpFull
  $dockerArgs += @('-v', "${dumpDir}:/dump:ro")
  Set-ManagedEnv 'BACKUP_DUMP_FILE' "/dump/${dumpName}"
  Set-ManagedEnv 'TARGET_DATABASE_URL' (ConvertTo-ContainerUrl $TargetDatabaseUrl)
  $dockerArgs += @('-e', 'BACKUP_DUMP_FILE', '-e', 'TARGET_DATABASE_URL')
  $scriptArgs = @('/scripts/restore.sh')
  if ($Force) {
    $scriptArgs += '--force'
  }
}

$exitCode = 1
try {
  & docker @dockerArgs $Image @scriptArgs
  $exitCode = $LASTEXITCODE
} finally {
  foreach ($name in $managedVars.Keys) {
    [Environment]::SetEnvironmentVariable($name, $savedVars[$name], 'Process')
  }
}

exit $exitCode
