#!/usr/bin/env bash
# Alerte en cas d'échec de sauvegarde ou de restauration.
#
# Écrit toujours le message sur stderr et dans un fichier de journal (alerts.log).
# Si BACKUP_ALERT_WEBHOOK_URL est définie, envoie un POST JSON à cette URL. Aucune URL réelle
# n'est présente dans le dépôt : la valeur vient de l'environnement (voir .env.example).
# Aucun secret n'est affiché ni journalisé ; l'URL du webhook n'est jamais imprimée.
#
# Utilisation : bash notify.sh "<sujet>" "<message>"
# Aucune dépendance ajoutée : curl s'il est présent, sinon openssl (HTTPS) ou /dev/tcp (HTTP),
# tous deux disponibles dans l'image postgres:18.6.

set -euo pipefail

SUBJECT="${1:-Alerte sauvegarde}"
MESSAGE="${2:-Une erreur est survenue.}"

LOG_DIR="${BACKUP_LOG_DIR:-${BACKUP_DIR:-/tmp}/logs}"
mkdir -p "$LOG_DIR" 2>/dev/null || true
ALERT_LOG="${LOG_DIR}/alerts.log"
TIMESTAMP="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
LINE="${TIMESTAMP} [${SUBJECT}] ${MESSAGE}"

printf '%s\n' "$LINE" >>"$ALERT_LOG" 2>/dev/null || true
printf 'ALERTE : %s — %s\n' "$SUBJECT" "$MESSAGE" >&2

if [[ -z "${BACKUP_ALERT_WEBHOOK_URL:-}" ]]; then
  exit 0
fi

# Échappement JSON minimal (backslash, guillemets, retours à la ligne).
escape_json() {
  local s="$1"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  s="${s//$'\n'/\\n}"
  s="${s//$'\r'/\\r}"
  printf '%s' "$s"
}

HOST_VALUE="${HOSTNAME:-$(hostname 2>/dev/null || printf 'inconnu')}"
PAYLOAD="$(printf '{"event":"backup-alert","subject":"%s","message":"%s","hostname":"%s","timestamp":"%s"}' \
  "$(escape_json "$SUBJECT")" "$(escape_json "$MESSAGE")" "$(escape_json "$HOST_VALUE")" "$TIMESTAMP")"

send_post() {
  local url="$1"
  local payload="$2"
  local rest proto hostport host port path status

  # 1) curl si présent (poste, CI, conteneur enrichi).
  if command -v curl >/dev/null 2>&1; then
    if curl -fsS --max-time 10 -X POST \
      -H 'Content-Type: application/json' --data "$payload" "$url" >/dev/null 2>&1; then
      return 0
    fi
    return 1
  fi

  # 2) Repli sans curl : parsing minimal de l'URL.
  if [[ ! "$url" =~ ^(https?)://([^/]+)(/.*)?$ ]]; then
    return 1
  fi
  proto="${BASH_REMATCH[1]}"
  hostport="${BASH_REMATCH[2]}"
  path="${BASH_REMATCH[3]:-/}"
  host="${hostport%%:*}"
  if [[ "$hostport" == *:* ]]; then
    port="${hostport##*:}"
  elif [[ "$proto" == "https" ]]; then
    port=443
  else
    port=80
  fi

  # Résolution IPv4 explicite : dans un conteneur Docker, host.docker.internal peut avoir une
  # entrée IPv6 que bash /dev/tcp ne sait pas joindre.
  connect_host="$host"
  if command -v getent >/dev/null 2>&1; then
    ipv4="$(getent ahostsv4 "$host" 2>/dev/null | awk 'NR == 1 { print $1 }' || true)"
    if [[ -n "$ipv4" ]]; then
      connect_host="$ipv4"
    fi
  fi

  # Content-Length en OCTETS (les accents UTF-8 font plus d'un octet par caractère).
  local payload_bytes
  payload_bytes="$(printf '%s' "$payload" | wc -c | tr -d '[:space:]')"

  if [[ "$proto" == "https" ]]; then
    status="$(
      printf 'POST %s HTTP/1.1\r\nHost: %s\r\nContent-Type: application/json\r\nContent-Length: %s\r\nConnection: close\r\n\r\n%s' \
        "$path" "$hostport" "$payload_bytes" "$payload" |
        timeout 10 openssl s_client -quiet -connect "${connect_host}:${port}" -servername "$host" 2>/dev/null |
        head -n 1 || true
    )"
  else
    status="$(
      exec 3<>"/dev/tcp/${connect_host}/${port}" || exit 1
      printf 'POST %s HTTP/1.1\r\nHost: %s\r\nContent-Type: application/json\r\nContent-Length: %s\r\nConnection: close\r\n\r\n%s' \
        "$path" "$hostport" "$payload_bytes" "$payload" >&3
      IFS= read -r line <&3 || true
      exec 3<&- 3>&-
      printf '%s' "$line"
    )" || status=""
  fi

  if [[ "$status" =~ ^HTTP/[0-9.]+\ 2[0-9][0-9] ]]; then
    return 0
  fi
  return 1
}

if send_post "$BACKUP_ALERT_WEBHOOK_URL" "$PAYLOAD"; then
  printf '%s Webhook d’alerte notifié.\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >>"$ALERT_LOG" 2>/dev/null || true
  exit 0
fi

printf '%s Échec de l’envoi du webhook d’alerte (le message reste dans %s).\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$ALERT_LOG" >>"$ALERT_LOG" 2>/dev/null || true
printf 'AVERTISSEMENT : échec de l’envoi du webhook d’alerte.\n' >&2
exit 1
