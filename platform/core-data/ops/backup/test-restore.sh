#!/usr/bin/env bash
# Test de restauration de bout en bout (issue #13 — A2-06 Auto save).
#
# 1. démarre un PostgreSQL jetable estin-backup-test (postgres:18.6, port libre) ;
# 2. applique migrations + seed sur une base source, puis sauvegarde avec backup.sh ;
# 3. crée une base vide, restaure avec restore.sh, compare les comptes de lignes table par table ;
# 4. démarre @estin/core-data-api sur la base restaurée et vérifie /api/v1/core-data/health ;
# 5. teste un dump corrompu (échec de restore.sh + alerte notify.sh), le refus vers une base non
#    vide et le refus de la base de développement ;
# 6. teste la rotation de rétention (quotidiennes et hebdomadaires) ;
# 7. supprime uniquement son propre conteneur estin-backup-test.
#
# Ce script ne touche JAMAIS au conteneur estin-ci-pg ni à la base du port 5432.
# Prérequis : Docker, Node, pnpm, bash (Linux ou Git Bash sous Windows), image postgres:18.6.
#
# Usage : bash platform/core-data/ops/backup/test-restore.sh

set -euo pipefail

export MSYS_NO_PATHCONV=1

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../../.." && pwd)"
cd "$REPO_ROOT"
CONTAINER="estin-backup-test"
IMAGE="postgres:18.6"
DB_USER="estin"
DB_PASS="estin-dev-backup-test"
SOURCE_DB="estin_source"
RESTORE_DB="estin_restore"
TABLES=(academic_years semesters departments cohorts groups students enrollments teachers rooms)

TMP_ROOT="${TMPDIR:-/tmp}"
TMP_DIR="$(mktemp -d "${TMP_ROOT}/estin-backup-test-XXXXXX")"
BACKUP_ROOT="${TMP_DIR}/backups"
PASS_FILE="${TMP_DIR}/passphrase.txt"
CURL_LOG="${TMP_DIR}/webhook-received.jsonl"
MOCK_PORT=""
MOCK_PID=""
API_PID=""
HOST_PORT=""

to_docker_path() {
  if command -v cygpath >/dev/null 2>&1; then
    cygpath -m "$1"
  else
    printf '%s' "$1"
  fi
}

to_host_path() {
  if command -v cygpath >/dev/null 2>&1; then
    cygpath -w "$1"
  else
    printf '%s' "$1"
  fi
}

stop_background() {
  if [[ -n "$API_PID" ]]; then
    kill "$API_PID" >/dev/null 2>&1 || true
    wait "$API_PID" >/dev/null 2>&1 || true
    API_PID=""
  fi
  if [[ -n "$MOCK_PID" ]]; then
    kill "$MOCK_PID" >/dev/null 2>&1 || true
    wait "$MOCK_PID" >/dev/null 2>&1 || true
    MOCK_PID=""
  fi
}

cleanup() {
  local exit_code=$?
  stop_background
  # Seul notre propre conteneur est supprimé (jamais estin-ci-pg).
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  if ((exit_code == 0)); then
    rm -rf "$TMP_DIR"
  else
    printf '\nRépertoire temporaire conservé pour diagnostic : %s\n' "$TMP_DIR" >&2
  fi
}
trap cleanup EXIT

psql_query() {
  local database="$1"
  local sql="$2"
  docker exec -e PGPASSWORD="$DB_PASS" "$CONTAINER" \
    psql -X -tA -U "$DB_USER" -d "$database" -v ON_ERROR_STOP=1 -c "$sql"
}

client_docker() {
  # Exécute un script .sh dans un conteneur client postgres:18.6 (outils pg_dump/pg_restore/openssl).
  # Dernier argument = script à exécuter ; les précédents = options docker (env, volumes).
  local backup_root="$1"
  shift
  local args=("$@")
  local last=$(( ${#args[@]} - 1 ))
  local script="${args[$last]}"
  unset "args[$last]"
  docker run --rm \
    --add-host=host.docker.internal:host-gateway \
    --user "$(id -u):$(id -g)" \
    --entrypoint bash \
    -v "$(to_docker_path "$SCRIPT_DIR"):/scripts:ro" \
    -v "$(to_docker_path "$backup_root"):/backup" \
    -v "$(to_docker_path "$PASS_FILE"):/run/secrets/backup_passphrase:ro" \
    "${args[@]}" \
    "$IMAGE" "$script"
}

echo "=== 1. Démarrage du PostgreSQL jetable ${CONTAINER} (${IMAGE}) ==="
if docker ps -a --format '{{.Names}}' | grep -qx "$CONTAINER"; then
  docker rm -f "$CONTAINER" >/dev/null
fi
docker run -d --name "$CONTAINER" \
  -e POSTGRES_USER="$DB_USER" \
  -e POSTGRES_PASSWORD="$DB_PASS" \
  -e POSTGRES_DB=postgres \
  -p 127.0.0.1::5432 \
  "$IMAGE" >/dev/null
HOST_PORT="$(docker port "$CONTAINER" 5432/tcp | head -n 1 | awk -F: '{print $NF}')"
if [[ -z "$HOST_PORT" ]]; then
  echo "Impossible de déterminer le port publié de ${CONTAINER}." >&2
  exit 1
fi
echo "Conteneur ${CONTAINER} démarré sur le port libre ${HOST_PORT}."

for _ in $(seq 1 30); do
  if docker exec "$CONTAINER" pg_isready -U "$DB_USER" -d postgres >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
docker exec "$CONTAINER" pg_isready -U "$DB_USER" -d postgres
echo "PostgreSQL prêt."

docker exec -e PGPASSWORD="$DB_PASS" "$CONTAINER" createdb -U "$DB_USER" "$SOURCE_DB"
docker exec -e PGPASSWORD="$DB_PASS" "$CONTAINER" createdb -U "$DB_USER" "$RESTORE_DB"
echo "Bases ${SOURCE_DB} et ${RESTORE_DB} (vide) créées."

echo
echo "=== 2. Migrations + seed sur la base source, puis sauvegarde ==="
SOURCE_URL="postgresql://${DB_USER}:${DB_PASS}@localhost:${HOST_PORT}/${SOURCE_DB}?schema=core_data"
SOURCE_URL_CONTAINER="postgresql://${DB_USER}:${DB_PASS}@host.docker.internal:${HOST_PORT}/${SOURCE_DB}?schema=core_data"
RESTORE_URL_CONTAINER="postgresql://${DB_USER}:${DB_PASS}@host.docker.internal:${HOST_PORT}/${RESTORE_DB}?schema=core_data"
RESTORE_URL_HOST="postgresql://${DB_USER}:${DB_PASS}@localhost:${HOST_PORT}/${RESTORE_DB}?schema=core_data"

DATABASE_URL="$SOURCE_URL" pnpm --filter @estin/core-data-api db:deploy
DATABASE_URL="$SOURCE_URL" node platform/core-data/api/scripts/seed.mjs

# Passphrase de test manifestement fictive, dans un fichier temporaire hors dépôt.
printf 'estin-passphrase-de-test-fictive-ne-pas-utiliser-en-production\n' >"$PASS_FILE"
chmod 600 "$PASS_FILE" 2>/dev/null || true
mkdir -p "$BACKUP_ROOT"

echo "--- backup.sh (chiffré AES-256, rétention 7/4) ---"
client_docker "$BACKUP_ROOT" \
  -e DATABASE_URL="$SOURCE_URL_CONTAINER" \
  -e BACKUP_DIR=/backup \
  -e BACKUP_SCHEMAS=core_data \
  -e BACKUP_RETENTION_DAILY=7 \
  -e BACKUP_RETENTION_WEEKLY=4 \
  -e BACKUP_PASSPHRASE_FILE=/run/secrets/backup_passphrase \
  -e BACKUP_LOG_DIR=/backup/logs \
  /scripts/backup.sh

DUMP_PATH="$(find "${BACKUP_ROOT}/core_data" -maxdepth 1 -type f -name 'core_data_*.dump.enc' | sort -r | head -n 1 || true)"
DUMP_BASENAME=""
if [[ -n "$DUMP_PATH" ]]; then
  DUMP_BASENAME="$(basename "$DUMP_PATH")"
fi
if [[ -z "$DUMP_BASENAME" ]]; then
  echo "Aucun dump chiffré produit par backup.sh." >&2
  exit 1
fi
echo "Dump produit : ${DUMP_BASENAME} (+ ${DUMP_BASENAME}.sha256)"

echo
echo "=== 3. Restauration dans la base vide ${RESTORE_DB} et comparaison table par table ==="
client_docker "$BACKUP_ROOT" \
  -e BACKUP_DUMP_FILE="/backup/core_data/${DUMP_BASENAME}" \
  -e TARGET_DATABASE_URL="$RESTORE_URL_CONTAINER" \
  -e BACKUP_PASSPHRASE_FILE=/run/secrets/backup_passphrase \
  -e BACKUP_LOG_DIR=/backup/logs \
  /scripts/restore.sh

source_counts="${TMP_DIR}/source-counts.txt"
restored_counts="${TMP_DIR}/restored-counts.txt"
: >"$source_counts"
: >"$restored_counts"
for table in "${TABLES[@]}"; do
  src_count="$(psql_query "$SOURCE_DB" "SELECT count(*) FROM core_data.${table};" | tr -d '[:space:]')"
  dst_count="$(psql_query "$RESTORE_DB" "SELECT count(*) FROM core_data.${table};" | tr -d '[:space:]')"
  printf '%s=%s\n' "$table" "$src_count" >>"$source_counts"
  printf '%s=%s\n' "$table" "$dst_count" >>"$restored_counts"
  printf '  %-16s source=%-5s restaurée=%-5s\n' "$table" "$src_count" "$dst_count"
  if [[ "$src_count" != "$dst_count" ]]; then
    echo "Écart de comptes sur ${table} : source=${src_count}, restaurée=${dst_count}" >&2
    exit 1
  fi
done
if ! diff -u "$source_counts" "$restored_counts"; then
  echo "Les comptes table par table diffèrent entre la source et la base restaurée." >&2
  exit 1
fi
for seq in student_id_seq teacher_id_seq; do
  src_seq="$(psql_query "$SOURCE_DB" "SELECT last_value || ':' || is_called FROM core_data.${seq};" | tr -d '[:space:]')"
  dst_seq="$(psql_query "$RESTORE_DB" "SELECT last_value || ':' || is_called FROM core_data.${seq};" | tr -d '[:space:]')"
  printf '  séquence %-15s source=%s restaurée=%s\n' "$seq" "$src_seq" "$dst_seq"
  if [[ "$src_seq" != "$dst_seq" ]]; then
    echo "Écart de séquence sur ${seq} : source=${src_seq}, restaurée=${dst_seq}" >&2
    exit 1
  fi
done
echo "Comptes de lignes identiques sur les ${#TABLES[@]} tables (et séquences alignées)."

echo
echo "=== 4. Démarrage de @estin/core-data-api sur la base restaurée ==="
pnpm --filter @estin/core-data-api build >/dev/null
API_PORT="$(node -e "const net=require('net');const s=net.createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close();});")"
DATABASE_URL="$RESTORE_URL_HOST" \
  PORT="$API_PORT" \
  IDENTITY_ISSUER_URL="http://localhost:8080/realms/estin" \
  LOG_LEVEL=error \
  node platform/core-data/api/dist/main.js >"${TMP_DIR}/api.log" 2>&1 &
API_PID=$!
HEALTH=""
for _ in $(seq 1 30); do
  if HEALTH="$(curl -fsS --max-time 2 "http://127.0.0.1:${API_PORT}/api/v1/core-data/health" 2>/dev/null)"; then
    break
  fi
  if ! kill -0 "$API_PID" >/dev/null 2>&1; then
    echo "Le service s'est arrêté avant de répondre :" >&2
    cat "${TMP_DIR}/api.log" >&2
    exit 1
  fi
  sleep 1
done
if [[ -z "$HEALTH" ]]; then
  echo "L'endpoint de santé n'a pas répondu à temps." >&2
  cat "${TMP_DIR}/api.log" >&2
  exit 1
fi
echo "GET /api/v1/core-data/health → ${HEALTH}"
if [[ "$HEALTH" != *'"status":"ok"'* || "$HEALTH" != *'"version":"0.4.0"'* ]]; then
  echo "Réponse de santé inattendue : ${HEALTH}" >&2
  exit 1
fi
stop_background

echo
echo "=== 5. Échecs attendus, garde-fous et alerte notify.sh ==="
# Petit serveur HTTP local pour vérifier le POST réel du webhook d'alerte.
cat >"${TMP_DIR}/mock-webhook.mjs" <<'NODE'
import http from 'node:http';
import fs from 'node:fs';
const port = Number(process.argv[2]);
const logFile = process.argv[3];
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    fs.appendFileSync(logFile, JSON.stringify({ method: req.method, url: req.url, body }) + '\n');
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
  });
});
server.listen(port, '0.0.0.0', () => console.log('mock-webhook prêt'));
NODE
MOCK_PORT="$(node -e "const net=require('net');const s=net.createServer();s.listen(0,'0.0.0.0',()=>{console.log(s.address().port);s.close();});")"
: >"$CURL_LOG"
node "$(to_host_path "${TMP_DIR}/mock-webhook.mjs")" "$MOCK_PORT" "$(to_host_path "$CURL_LOG")" >"${TMP_DIR}/mock.log" 2>&1 &
MOCK_PID=$!
sleep 1
if ! kill -0 "$MOCK_PID" >/dev/null 2>&1; then
  echo "Le serveur webhook de test n'a pas démarré :" >&2
  cat "${TMP_DIR}/mock.log" >&2
  exit 1
fi
WEBHOOK_URL="http://host.docker.internal:${MOCK_PORT}/hook"
echo "Serveur webhook de test sur le port ${MOCK_PORT}."

# 5a. Dump corrompu : copie du dump valide avec checksum d'origine puis altération.
CORRUPT_DIR="${TMP_DIR}/corrupt"
mkdir -p "$CORRUPT_DIR"
cp "${BACKUP_ROOT}/core_data/${DUMP_BASENAME}" "${CORRUPT_DIR}/${DUMP_BASENAME}"
cp "${BACKUP_ROOT}/core_data/${DUMP_BASENAME}.sha256" "${CORRUPT_DIR}/${DUMP_BASENAME}.sha256"
printf 'donnees-corrompues' >>"${CORRUPT_DIR}/${DUMP_BASENAME}"

set +e
CORRUPT_OUTPUT="$(
  client_docker "$BACKUP_ROOT" \
    -e BACKUP_DUMP_FILE="/corrupt/${DUMP_BASENAME}" \
    -e TARGET_DATABASE_URL="$RESTORE_URL_CONTAINER" \
    -e BACKUP_PASSPHRASE_FILE=/run/secrets/backup_passphrase \
    -e BACKUP_LOG_DIR=/backup/logs \
    -e BACKUP_ALERT_WEBHOOK_URL="$WEBHOOK_URL" \
    -v "$(to_docker_path "$CORRUPT_DIR"):/corrupt:ro" \
    /scripts/restore.sh 2>&1
)"
CORRUPT_STATUS=$?
set -e
printf '%s\n' "$CORRUPT_OUTPUT"
if ((CORRUPT_STATUS == 0)); then
  echo "ÉCHEC DU TEST : restore.sh aurait dû échouer sur un dump corrompu." >&2
  exit 1
fi
if [[ "$CORRUPT_OUTPUT" != *"checksum"* ]]; then
  echo "ÉCHEC DU TEST : le message d'échec ne mentionne pas le checksum." >&2
  exit 1
fi
if [[ ! -f "${BACKUP_ROOT}/logs/alerts.log" ]] || ! grep -q "Échec de restauration" "${BACKUP_ROOT}/logs/alerts.log"; then
  echo "ÉCHEC DU TEST : notify.sh n'a pas journalisé l'alerte." >&2
  exit 1
fi
sleep 1
if [[ ! -s "$CURL_LOG" ]] || ! grep -q '"method":"POST"' "$CURL_LOG" || ! grep -q 'backup-alert' "$CURL_LOG"; then
  echo "ÉCHEC DU TEST : le webhook d'alerte n'a pas reçu de POST." >&2
  cat "${TMP_DIR}/mock.log" >&2 || true
  exit 1
fi
echo "Dump corrompu : restore.sh a échoué (code ${CORRUPT_STATUS}) et notify.sh a alerté (journal + webhook POST)."
echo "Journal d'alerte : $(tail -n 2 "${BACKUP_ROOT}/logs/alerts.log" | tr '\n' ' | ')"

# 5b. Refus de restaurer vers une base non vide (la base source).
set +e
NONEMPTY_OUTPUT="$(
  client_docker "$BACKUP_ROOT" \
    -e BACKUP_DUMP_FILE="/backup/core_data/${DUMP_BASENAME}" \
    -e TARGET_DATABASE_URL="$SOURCE_URL_CONTAINER" \
    -e BACKUP_PASSPHRASE_FILE=/run/secrets/backup_passphrase \
    -e BACKUP_LOG_DIR=/backup/logs \
    /scripts/restore.sh 2>&1
)"
NONEMPTY_STATUS=$?
set -e
printf '%s\n' "$NONEMPTY_OUTPUT"
if ((NONEMPTY_STATUS == 0)) || [[ "$NONEMPTY_OUTPUT" != *"pas vide"* ]]; then
  echo "ÉCHEC DU TEST : la restauration vers une base non vide aurait dû être refusée." >&2
  exit 1
fi
echo "Base non vide : restauration refusée (code ${NONEMPTY_STATUS})."

# 5c. Refus de la base de développement (localhost:5432/estin), vérifié sans connexion.
set +e
DEV_OUTPUT="$(
  client_docker "$BACKUP_ROOT" \
    -e BACKUP_DUMP_FILE="/backup/core_data/${DUMP_BASENAME}" \
    -e TARGET_DATABASE_URL="postgresql://estin:estin-dev@localhost:5432/estin?schema=core_data" \
    -e BACKUP_PASSPHRASE_FILE=/run/secrets/backup_passphrase \
    -e BACKUP_LOG_DIR=/backup/logs \
    /scripts/restore.sh 2>&1
)"
DEV_STATUS=$?
set -e
printf '%s\n' "$DEV_OUTPUT"
if ((DEV_STATUS == 0)) || [[ "$DEV_OUTPUT" != *"base de développement"* ]]; then
  echo "ÉCHEC DU TEST : la base de développement aurait dû être refusée sans --force." >&2
  exit 1
fi
echo "Base de développement : restauration refusée sans --force (code ${DEV_STATUS})."
stop_background

echo
echo "=== 6. Rotation de rétention (3 quotidiennes / 2 hebdomadaires) ==="
ROTATION_ROOT="${TMP_DIR}/rotation"
mkdir -p "${ROTATION_ROOT}/core_data/weekly"
for day in 01 02 03 04 05 06 07 08 09 10; do
  f="${ROTATION_ROOT}/core_data/core_data_202601${day}-010000.dump"
  printf 'ancien-dump-%s' "$day" >"$f"
  (cd "${ROTATION_ROOT}/core_data" && sha256sum "$(basename "$f")" >"$(basename "$f").sha256")
done
for day in 01 02 03 04; do
  f="${ROTATION_ROOT}/core_data/weekly/core_data_202512${day}-010000.dump"
  printf 'ancien-hebdo-%s' "$day" >"$f"
  (cd "${ROTATION_ROOT}/core_data/weekly" && sha256sum "$(basename "$f")" >"$(basename "$f").sha256")
done
TODAY_DOW="$(date -u +%u)"
echo "Avant : $(find "${ROTATION_ROOT}/core_data" -maxdepth 1 -type f \( -name 'core_data_*.dump' -o -name 'core_data_*.dump.enc' \) | wc -l | tr -d ' ') quotidiennes, $(find "${ROTATION_ROOT}/core_data/weekly" -maxdepth 1 -type f \( -name 'core_data_*.dump' -o -name 'core_data_*.dump.enc' \) | wc -l | tr -d ' ') hebdomadaires."
client_docker "$ROTATION_ROOT" \
  -e DATABASE_URL="$SOURCE_URL_CONTAINER" \
  -e BACKUP_DIR=/backup \
  -e BACKUP_SCHEMAS=core_data \
  -e BACKUP_RETENTION_DAILY=3 \
  -e BACKUP_RETENTION_WEEKLY=2 \
  -e BACKUP_WEEKLY_DAY="$TODAY_DOW" \
  -e BACKUP_PASSPHRASE_FILE=/run/secrets/backup_passphrase \
  -e BACKUP_LOG_DIR=/backup/logs \
  /scripts/backup.sh

daily_count="$(find "${ROTATION_ROOT}/core_data" -maxdepth 1 -type f \( -name 'core_data_*.dump' -o -name 'core_data_*.dump.enc' \) | wc -l | tr -d ' ')"
weekly_count="$(find "${ROTATION_ROOT}/core_data/weekly" -maxdepth 1 -type f \( -name 'core_data_*.dump' -o -name 'core_data_*.dump.enc' \) | wc -l | tr -d ' ')"
echo "Après : ${daily_count} quotidiennes (attendu 3), ${weekly_count} hebdomadaires (attendu 2)."
if [[ "$daily_count" != "3" || "$weekly_count" != "2" ]]; then
  echo "ÉCHEC DU TEST : rotation incorrecte (quotidiennes=${daily_count}, hebdomadaires=${weekly_count})." >&2
  exit 1
fi
orphans="$(find "${ROTATION_ROOT}/core_data" -type f -name '*.sha256' | while read -r checksum; do [[ -f "${checksum%.sha256}" ]] || echo "$checksum"; done)"
if [[ -n "$orphans" ]]; then
  echo "ÉCHEC DU TEST : fichiers .sha256 orphelins après rotation : ${orphans}" >&2
  exit 1
fi
echo "Rotation OK : aucune empreinte orpheline."
echo "Fichiers quotidiens conservés :"
find "${ROTATION_ROOT}/core_data" -maxdepth 1 -type f \( -name 'core_data_*.dump' -o -name 'core_data_*.dump.enc' \) | sort | while read -r f; do echo "  $(basename "$f")"; done
echo "Fichiers hebdomadaires conservés :"
find "${ROTATION_ROOT}/core_data/weekly" -maxdepth 1 -type f \( -name 'core_data_*.dump' -o -name 'core_data_*.dump.enc' \) | sort | while read -r f; do echo "  $(basename "$f")"; done

echo
echo "=== 7. Fin du test : suppression de ${CONTAINER} uniquement ==="
echo "Tous les contrôles sont passés avec succès."
