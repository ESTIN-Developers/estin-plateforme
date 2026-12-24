#!/usr/bin/env bash
# Sauvegarde PostgreSQL du noyau de données (P2) — un dump custom par schéma.
#
# Variables d'environnement :
#   DATABASE_URL             obligatoire — URL PostgreSQL source (le paramètre ?schema=… est ignoré)
#   BACKUP_DIR               obligatoire — répertoire de destination HORS dépôt
#   BACKUP_SCHEMAS           liste de schémas séparés par des virgules (défaut : core_data)
#   BACKUP_RETENTION_DAILY   nombre de sauvegardes quotidiennes gardées (défaut : 7)
#   BACKUP_RETENTION_WEEKLY  nombre de sauvegardes hebdomadaires gardées (défaut : 4)
#   BACKUP_PASSPHRASE_FILE   fichier de passphrase hors dépôt ; si absent, dump en clair
#   BACKUP_WEEKLY_DAY        jour ISO 1-7 archivé en hebdomadaire (défaut : 7 = dimanche)
#   BACKUP_LOG_DIR           répertoire des journaux (défaut : $BACKUP_DIR/logs)
#   BACKUP_ALERT_WEBHOOK_URL webhook optionnel d'alerte en cas d'échec
#
# Usage : bash backup.sh
# Aucun mot de passe ni passphrase n'est affiché ou journalisé.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# --- Utilitaires communs ------------------------------------------------------

# Journalise une ligne horodatée dans le fichier de journal et sur la sortie standard.
log() {
  local line
  line="$(date -u +%Y-%m-%dT%H:%M:%SZ) $*"
  printf '%s\n' "$line"
  if [[ -n "${LOG_FILE:-}" ]]; then
    printf '%s\n' "$line" >>"$LOG_FILE" 2>/dev/null || true
  fi
}

# Extrait les paramètres de connexion d'une URL PostgreSQL sans jamais les afficher.
# Le paramètre ?schema=… utilisé par Prisma est ignoré (pg_dump cible des schémas via -n).
parse_database_url() {
  local url="$1"
  if [[ ! "$url" =~ ^postgres(ql)?://([^:@/]+)(:([^@/]*))?@([^:/?]+)(:([0-9]+))?/([^?]+) ]]; then
    printf 'DATABASE_URL invalide : format attendu postgresql://utilisateur:motdepasse@hote:port/base\n' >&2
    return 1
  fi
  DB_USER="${BASH_REMATCH[2]}"
  DB_PASS="${BASH_REMATCH[4]:-}"
  DB_HOST="${BASH_REMATCH[5]}"
  DB_PORT="${BASH_REMATCH[7]:-5432}"
  DB_NAME="${BASH_REMATCH[8]}"
  if [[ -z "$DB_NAME" ]]; then
    printf 'DATABASE_URL invalide : nom de base manquant.\n' >&2
    return 1
  fi
}

# Calcule l'empreinte SHA-256 d'un fichier et écrit le fichier .sha256 associé.
write_checksum() {
  local file="$1"
  local dir base
  dir="$(dirname "$file")"
  base="$(basename "$file")"
  (cd "$dir" && sha256sum "$base" >"$base.sha256")
}

# Chiffre un fichier avec OpenSSL (AES-256-CBC + PBKDF2), passphrase lue dans un fichier.
encrypt_file() {
  local input="$1"
  local output="$2"
  openssl enc -aes-256-cbc -pbkdf2 -salt \
    -in "$input" -out "$output" -pass "file:${BACKUP_PASSPHRASE_FILE}" 2>/dev/null
}

# Fait tourner les sauvegardes d'un répertoire en gardant les N plus récentes.
# Les noms horodatés (AAAAMMJJ-HHMMSS) se trient lexicographiquement.
rotate_directory() {
  local dir="$1"
  local schema="$2"
  local keep="$3"
  local i=0 f c
  mapfile -t files < <(
    find "$dir" -maxdepth 1 -type f \
      \( -name "${schema}_*.dump" -o -name "${schema}_*.dump.enc" \) | sort -r
  )
  for f in "${files[@]}"; do
    i=$((i + 1))
    if ((i > keep)); then
      rm -f "$f" "$f.sha256"
    fi
  done
  # Supprime les .sha256 orphelins (sans dump associé).
  while IFS= read -r c; do
    [[ -f "${c%.sha256}" ]] || rm -f "$c"
  done < <(find "$dir" -maxdepth 1 -type f -name "${schema}_*.sha256")
}

# --- Gestion des erreurs et de l'alerte --------------------------------------

CURRENT_STEP="initialisation"
LOG_FILE=""

on_error() {
  local code=$? line="$1"
  set +e
  local msg="Échec de la sauvegarde pendant : ${CURRENT_STEP} (ligne ${line}, code ${code})."
  printf '%s ERREUR %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$msg" >&2
  if [[ -n "$LOG_FILE" ]]; then
    printf '%s ERREUR %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$msg" >>"$LOG_FILE" 2>/dev/null
  fi
  if [[ -f "$SCRIPT_DIR/notify.sh" ]]; then
    bash "$SCRIPT_DIR/notify.sh" "Échec de sauvegarde" "$msg" || true
  fi
  exit "$code"
}
trap 'on_error $LINENO' ERR

# Échoue proprement (message, journal, alerte) sans exposer de secret.
fail() {
  local message="$1"
  printf '%s ERREUR %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$message" >&2
  if [[ -n "$LOG_FILE" ]]; then
    printf '%s ERREUR %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$message" >>"$LOG_FILE" 2>/dev/null || true
  fi
  if [[ -f "$SCRIPT_DIR/notify.sh" ]]; then
    bash "$SCRIPT_DIR/notify.sh" "Échec de sauvegarde" "$message" || true
  fi
  exit 1
}

# --- Paramètres ---------------------------------------------------------------

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  sed -n '2,16p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  exit 0
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  printf 'DATABASE_URL est obligatoire.\n' >&2
  exit 1
fi
if [[ -z "${BACKUP_DIR:-}" ]]; then
  printf 'BACKUP_DIR est obligatoire (répertoire hors dépôt).\n' >&2
  exit 1
fi

BACKUP_SCHEMAS="${BACKUP_SCHEMAS:-core_data}"
BACKUP_RETENTION_DAILY="${BACKUP_RETENTION_DAILY:-7}"
BACKUP_RETENTION_WEEKLY="${BACKUP_RETENTION_WEEKLY:-4}"
BACKUP_WEEKLY_DAY="${BACKUP_WEEKLY_DAY:-7}"
BACKUP_LOG_DIR="${BACKUP_LOG_DIR:-${BACKUP_DIR}/logs}"
export BACKUP_LOG_DIR

if [[ ! "$BACKUP_RETENTION_DAILY" =~ ^[0-9]+$ ]] || ((BACKUP_RETENTION_DAILY < 1)); then
  printf 'BACKUP_RETENTION_DAILY doit être un entier >= 1.\n' >&2
  exit 1
fi
if [[ ! "$BACKUP_RETENTION_WEEKLY" =~ ^[0-9]+$ ]] || ((BACKUP_RETENTION_WEEKLY < 1)); then
  printf 'BACKUP_RETENTION_WEEKLY doit être un entier >= 1.\n' >&2
  exit 1
fi
if [[ ! "$BACKUP_WEEKLY_DAY" =~ ^[1-7]$ ]]; then
  printf 'BACKUP_WEEKLY_DAY doit être un entier entre 1 et 7.\n' >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR" "$BACKUP_LOG_DIR"
umask 077
LOG_FILE="$BACKUP_LOG_DIR/backup.log"

CURRENT_STEP="lecture de DATABASE_URL"
parse_database_url "$DATABASE_URL"
export PGHOST="$DB_HOST" PGPORT="$DB_PORT" PGUSER="$DB_USER" PGDATABASE="$DB_NAME"
if [[ -n "$DB_PASS" ]]; then
  export PGPASSWORD="$DB_PASS"
fi
unset DB_PASS

ENCRYPT=0
if [[ -n "${BACKUP_PASSPHRASE_FILE:-}" ]]; then
  if [[ ! -f "$BACKUP_PASSPHRASE_FILE" ]]; then
    fail "BACKUP_PASSPHRASE_FILE introuvable ou illisible."
  fi
  ENCRYPT=1
else
  log "AVERTISSEMENT : aucune passphrase fournie (BACKUP_PASSPHRASE_FILE vide) — dumps en clair."
fi

# Schémas à sauvegarder (noms validés pour éviter toute injection dans les chemins).
IFS=',' read -r -a RAW_SCHEMAS <<<"$BACKUP_SCHEMAS"
SCHEMAS=()
for raw_schema in "${RAW_SCHEMAS[@]}"; do
  schema="$(printf '%s' "$raw_schema" | tr -d '[:space:]')"
  [[ -z "$schema" ]] && continue
  if [[ ! "$schema" =~ ^[a-zA-Z_][a-zA-Z0-9_]*$ ]]; then
    fail "Nom de schéma invalide dans BACKUP_SCHEMAS : ${schema}."
  fi
  SCHEMAS+=("$schema")
done
if ((${#SCHEMAS[@]} == 0)); then
  fail "BACKUP_SCHEMAS est vide."
fi

TS="$(date -u +%Y%m%d-%H%M%S)"
TODAY_DOW="$(date -u +%u)"
log "Début de la sauvegarde : schémas=[${SCHEMAS[*]}] rétention=${BACKUP_RETENTION_DAILY}j/${BACKUP_RETENTION_WEEKLY}s chiffrement=$([[ $ENCRYPT -eq 1 ]] && echo oui || echo non)."

for schema in "${SCHEMAS[@]}"; do
  SCHEMA_DIR="${BACKUP_DIR}/${schema}"
  mkdir -p "$SCHEMA_DIR"

  TMP_DUMP="$(mktemp "${BACKUP_DIR}/.tmp-${schema}-XXXXXX.dump")"
  CURRENT_STEP="pg_dump du schéma ${schema}"
  if ! pg_dump --format=custom --no-owner --no-privileges --schema="$schema" --file="$TMP_DUMP"; then
    rm -f "$TMP_DUMP"
    fail "pg_dump a échoué pour le schéma ${schema}."
  fi
  if [[ ! -s "$TMP_DUMP" ]]; then
    rm -f "$TMP_DUMP"
    fail "le dump du schéma ${schema} est vide."
  fi

  if ((ENCRYPT == 1)); then
    CURRENT_STEP="chiffrement du schéma ${schema}"
    FINAL_FILE="${SCHEMA_DIR}/${schema}_${TS}.dump.enc"
    if ! encrypt_file "$TMP_DUMP" "$FINAL_FILE"; then
      rm -f "$TMP_DUMP" "$FINAL_FILE"
      fail "le chiffrement a échoué pour le schéma ${schema}."
    fi
    rm -f "$TMP_DUMP"
  else
    FINAL_FILE="${SCHEMA_DIR}/${schema}_${TS}.dump"
    mv "$TMP_DUMP" "$FINAL_FILE"
  fi
  chmod 600 "$FINAL_FILE" 2>/dev/null || true

  CURRENT_STEP="checksum du schéma ${schema}"
  write_checksum "$FINAL_FILE"
  if ! (cd "$(dirname "$FINAL_FILE")" && sha256sum --quiet -c "$(basename "$FINAL_FILE").sha256"); then
    fail "la vérification du checksum a échoué pour ${schema}."
  fi

  # Archive hebdomadaire : copie du dump du jour choisi dans weekly/ avant rotation.
  if [[ "$TODAY_DOW" == "$BACKUP_WEEKLY_DAY" ]]; then
    WEEKLY_DIR="${SCHEMA_DIR}/weekly"
    mkdir -p "$WEEKLY_DIR"
    cp -p "$FINAL_FILE" "${WEEKLY_DIR}/$(basename "$FINAL_FILE")"
    cp -p "${FINAL_FILE}.sha256" "${WEEKLY_DIR}/$(basename "$FINAL_FILE").sha256"
  fi

  # Rotation des quotidiennes puis des hebdomadaires.
  CURRENT_STEP="rotation du schéma ${schema}"
  rotate_directory "$SCHEMA_DIR" "$schema" "$BACKUP_RETENTION_DAILY"
  if [[ -d "${SCHEMA_DIR}/weekly" ]]; then
    rotate_directory "${SCHEMA_DIR}/weekly" "$schema" "$BACKUP_RETENTION_WEEKLY"
  fi

  CHECKSUM_VALUE="$(cut -d' ' -f1 "${FINAL_FILE}.sha256")"
  log "Sauvegarde OK : schéma=${schema} fichier=$(basename "$FINAL_FILE") sha256=${CHECKSUM_VALUE}"
done

log "Sauvegarde terminée avec succès."
