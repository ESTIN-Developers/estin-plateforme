#!/usr/bin/env bash
# Restauration PostgreSQL à partir d'un dump produit par backup.sh.
#
# Vérifie le checksum .sha256, déchiffre si le fichier se termine par .enc, puis restaure avec
# pg_restore vers une base cible. Refuse une base cible non vide ou la base de développement
# (localhost:5432/estin) sauf option explicite --force.
#
# Variables d'environnement :
#   BACKUP_PASSPHRASE_FILE   fichier de passphrase hors dépôt (obligatoire pour un dump .enc)
#   BACKUP_LOG_DIR           répertoire des journaux (défaut : $BACKUP_DIR/logs ou /tmp/logs)
#   BACKUP_DIR               utilisé pour le journal si BACKUP_LOG_DIR n'est pas défini
#   BACKUP_ALERT_WEBHOOK_URL webhook optionnel d'alerte en cas d'échec
#   BACKUP_DUMP_FILE         fichier dump si non passé en argument
#   TARGET_DATABASE_URL      URL cible si non passée en argument
#
# Usage : bash restore.sh <fichier.dump[.enc]> <url_base_cible> [--force]
# Aucun mot de passe ni passphrase n'est affiché ou journalisé.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# --- Utilitaires communs ------------------------------------------------------

log() {
  local line
  line="$(date -u +%Y-%m-%dT%H:%M:%SZ) $*"
  printf '%s\n' "$line"
  if [[ -n "${LOG_FILE:-}" ]]; then
    printf '%s\n' "$line" >>"$LOG_FILE" 2>/dev/null || true
  fi
}

# Extrait les paramètres de connexion d'une URL PostgreSQL sans jamais les afficher.
parse_database_url() {
  local url="$1"
  if [[ ! "$url" =~ ^postgres(ql)?://([^:@/]+)(:([^@/]*))?@([^:/?]+)(:([0-9]+))?/([^?]+) ]]; then
    printf 'URL cible invalide : format attendu postgresql://utilisateur:motdepasse@hote:port/base\n' >&2
    return 1
  fi
  DB_USER="${BASH_REMATCH[2]}"
  DB_PASS="${BASH_REMATCH[4]:-}"
  DB_HOST="${BASH_REMATCH[5]}"
  DB_PORT="${BASH_REMATCH[7]:-5432}"
  DB_NAME="${BASH_REMATCH[8]}"
  if [[ -z "$DB_NAME" ]]; then
    printf 'URL cible invalide : nom de base manquant.\n' >&2
    return 1
  fi
}

# --- Gestion des erreurs et de l'alerte --------------------------------------

CURRENT_STEP="initialisation"
LOG_FILE=""
WORK_FILE=""

on_error() {
  local code=$? line="$1"
  set +e
  local msg="Échec de la restauration pendant : ${CURRENT_STEP} (ligne ${line}, code ${code})."
  printf '%s ERREUR %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$msg" >&2
  if [[ -n "$LOG_FILE" ]]; then
    printf '%s ERREUR %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$msg" >>"$LOG_FILE" 2>/dev/null
  fi
  if [[ -f "$SCRIPT_DIR/notify.sh" ]]; then
    bash "$SCRIPT_DIR/notify.sh" "Échec de restauration" "$msg" || true
  fi
  [[ -n "$WORK_FILE" ]] && rm -f "$WORK_FILE"
  exit "$code"
}
trap 'on_error $LINENO' ERR

fail() {
  local message="$1"
  printf '%s ERREUR %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$message" >&2
  if [[ -n "$LOG_FILE" ]]; then
    printf '%s ERREUR %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$message" >>"$LOG_FILE" 2>/dev/null || true
  fi
  if [[ -f "$SCRIPT_DIR/notify.sh" ]]; then
    bash "$SCRIPT_DIR/notify.sh" "Échec de restauration" "$message" || true
  fi
  [[ -n "$WORK_FILE" ]] && rm -f "$WORK_FILE"
  exit 1
}

# --- Arguments ----------------------------------------------------------------

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  sed -n '2,17p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  exit 0
fi

DUMP_FILE="${BACKUP_DUMP_FILE:-}"
TARGET_URL="${TARGET_DATABASE_URL:-}"
FORCE=0
positional=0

for arg in "$@"; do
  case "$arg" in
    --force)
      FORCE=1
      ;;
    -*)
      printf 'Option inconnue : %s (seule option acceptée : --force).\n' "$arg" >&2
      exit 1
      ;;
    *)
      positional=$((positional + 1))
      if ((positional == 1)); then
        DUMP_FILE="$arg"
      elif ((positional == 2)); then
        TARGET_URL="$arg"
      else
        printf 'Trop d’arguments positionnels.\n' >&2
        exit 1
      fi
      ;;
  esac
done

BACKUP_LOG_DIR="${BACKUP_LOG_DIR:-${BACKUP_DIR:-/tmp}/logs}"
export BACKUP_LOG_DIR
mkdir -p "$BACKUP_LOG_DIR" 2>/dev/null || true
umask 077
LOG_FILE="$BACKUP_LOG_DIR/restore.log"

if [[ -z "$DUMP_FILE" ]]; then
  fail "fichier de dump manquant (argument ou BACKUP_DUMP_FILE)."
fi
if [[ -z "$TARGET_URL" ]]; then
  fail "URL de la base cible manquante (argument ou TARGET_DATABASE_URL)."
fi
if [[ ! -f "$DUMP_FILE" ]]; then
  fail "fichier de dump introuvable : $(basename "$DUMP_FILE")."
fi
if [[ ! -f "${DUMP_FILE}.sha256" ]]; then
  fail "fichier de checksum introuvable : $(basename "$DUMP_FILE").sha256."
fi

CURRENT_STEP="vérification du checksum"
if ! (cd "$(dirname "$DUMP_FILE")" && sha256sum --quiet -c "$(basename "$DUMP_FILE").sha256"); then
  fail "checksum SHA-256 invalide pour $(basename "$DUMP_FILE") : dump corrompu ou tronqué."
fi
log "Checksum vérifié : $(basename "$DUMP_FILE")."

CURRENT_STEP="lecture de l'URL cible"
parse_database_url "$TARGET_URL"
TARGET_HOST="$DB_HOST"
TARGET_PORT="$DB_PORT"
TARGET_NAME="$DB_NAME"
TARGET_USER="$DB_USER"
TARGET_PASS="$DB_PASS"
unset DB_PASS

# Garde-fou 1 : refus de la base de développement, vérifié AVANT toute connexion.
if [[ "$TARGET_NAME" == "estin" && "$TARGET_PORT" == "5432" ]] && \
  [[ "$TARGET_HOST" == "localhost" || "$TARGET_HOST" == "127.0.0.1" || "$TARGET_HOST" == "::1" ]]; then
  if ((FORCE != 1)); then
    fail "Restauration refusée : la base cible est la base de développement (localhost:5432/estin). Utilisez --force pour passer outre explicitement."
  fi
  log "AVERTISSEMENT : restauration forcée vers la base de développement (--force)."
fi

# Connexion à la base cible via libpq (jamais via l'URL en ligne de commande).
export PGHOST="$TARGET_HOST" PGPORT="$TARGET_PORT" PGUSER="$TARGET_USER" PGDATABASE="$TARGET_NAME"
if [[ -n "$TARGET_PASS" ]]; then
  export PGPASSWORD="$TARGET_PASS"
fi
unset TARGET_PASS

CURRENT_STEP="contrôle de la base cible"
OBJECT_COUNT=""
if ! OBJECT_COUNT="$(psql -X -tA -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast') AND n.nspname NOT LIKE 'pg_temp_%' AND n.nspname NOT LIKE 'pg_toast_temp_%' AND c.relkind IN ('r', 'p', 'S', 'v', 'm', 'f');" 2>/dev/null)"; then
  fail "impossible de se connecter à la base cible (vérifiez l'URL et que la base existe)."
fi
OBJECT_COUNT="$(printf '%s' "$OBJECT_COUNT" | tr -d '[:space:]')"
if [[ -z "$OBJECT_COUNT" || ! "$OBJECT_COUNT" =~ ^[0-9]+$ ]]; then
  fail "réponse inattendue lors du contrôle de la base cible."
fi
if ((OBJECT_COUNT > 0)) && ((FORCE != 1)); then
  fail "Restauration refusée : la base cible n'est pas vide (${OBJECT_COUNT} objet(s) utilisateur). Utilisez --force pour passer outre explicitement."
fi

# Déchiffrement éventuel.
RESTORE_INPUT="$DUMP_FILE"
if [[ "$DUMP_FILE" == *.enc ]]; then
  CURRENT_STEP="déchiffrement"
  if [[ -z "${BACKUP_PASSPHRASE_FILE:-}" || ! -f "${BACKUP_PASSPHRASE_FILE:-}" ]]; then
    fail "BACKUP_PASSPHRASE_FILE est obligatoire pour restaurer un dump chiffré (.enc)."
  fi
  WORK_FILE="$(mktemp "${TMPDIR:-/tmp}/estin-restore-XXXXXX.dump")"
  if ! openssl enc -d -aes-256-cbc -pbkdf2 \
    -in "$DUMP_FILE" -out "$WORK_FILE" -pass "file:${BACKUP_PASSPHRASE_FILE}" 2>/dev/null; then
    rm -f "$WORK_FILE"
    WORK_FILE=""
    fail "échec du déchiffrement du dump (passphrase incorrecte ou fichier altéré)."
  fi
  RESTORE_INPUT="$WORK_FILE"
  log "Dump déchiffré en fichier temporaire."
fi

# Restauration.
CURRENT_STEP="pg_restore vers la base cible"
PG_RESTORE_ARGS=(--no-owner --no-privileges --exit-on-error --single-transaction --dbname="$TARGET_NAME")
if ((FORCE == 1)); then
  PG_RESTORE_ARGS+=(--clean --if-exists)
fi
if ! pg_restore "${PG_RESTORE_ARGS[@]}" "$RESTORE_INPUT"; then
  fail "pg_restore a échoué vers la base cible."
fi

if [[ -n "$WORK_FILE" ]]; then
  rm -f "$WORK_FILE"
  WORK_FILE=""
fi

log "Restauration terminée avec succès : $(basename "$DUMP_FILE") → base ${TARGET_NAME}."
