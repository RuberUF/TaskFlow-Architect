#!/usr/bin/env bash
# Comprueba los tres servicios. Para otro entorno: API_URL=... WORKER_URL=... WEB_URL=... ./scripts/health-check.sh
set -euo pipefail

API_URL="${API_URL:-http://localhost:3000}"
WORKER_URL="${WORKER_URL:-http://localhost:8000}"
WEB_URL="${WEB_URL:-http://localhost:8080}"
# Margen para que despierte un servicio gratuito suspendido.
WAIT_SECONDS="${WAIT_SECONDS:-90}"
failures=0

command -v curl >/dev/null || { echo "Error: falta curl (sudo pacman -S curl)" >&2; exit 1; }

check() {
  local name="$1" url="$2" deadline=$((SECONDS + WAIT_SECONDS)) status
  while true; do
    status="$(curl --silent --output /dev/null --write-out '%{http_code}' --max-time "$WAIT_SECONDS" "$url" || true)"
    if [[ "$status" == "200" ]]; then
      printf 'ok      %-7s %s\n' "$name" "$url"
      return
    fi
    ((SECONDS < deadline)) || break
    sleep 3
  done
  printf 'fallo   %-7s %s (HTTP %s)\n' "$name" "$url" "$status"
  failures=$((failures + 1))
}

check api "${API_URL%/}/api/health"
check worker "${WORKER_URL%/}/health"
check web "${WEB_URL%/}/"

((failures == 0))
