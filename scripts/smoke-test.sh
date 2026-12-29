#!/usr/bin/env bash
# Recorre el flujo completo contra servicios reales en ejecución.
# Crea dos usuarios de prueba y elimina las tareas que genera.
set -euo pipefail

API_URL="${API_URL:-http://localhost:3000}"
API="${API_URL%/}/api"
RUN_ID="$(date +%s)-$RANDOM"
PASSWORD="smoke-$RUN_ID"
BODY=""

fail() {
  printf 'FALLO  %s\n' "$1" >&2
  exit 1
}

for command in curl jq; do
  command -v "$command" >/dev/null || fail "falta $command (sudo pacman -S $command)"
done

# call <código esperado> <método> <ruta> [token] [json]
call() {
  local expected="$1" method="$2" path="$3" token="${4:-}" json="${5:-}" response status
  local arguments=(--silent --show-error --max-time 90 --request "$method" --write-out $'\n%{http_code}')
  [[ -z "$token" ]] || arguments+=(--header "Authorization: Bearer $token")
  [[ -z "$json" ]] || arguments+=(--header 'Content-Type: application/json' --data "$json")
  response="$(curl "${arguments[@]}" "$API$path")" || fail "$method $path: sin respuesta"
  status="${response##*$'\n'}"
  BODY="${response%$'\n'*}"
  [[ "$status" == "$expected" ]] || fail "$method $path: se esperaba $expected y llegó $status: $BODY"
  printf 'ok     %-6s %-3s %s\n' "$method" "$status" "$path"
}

field() {
  jq --exit-status --raw-output "$1" <<<"$BODY"
}

register() {
  call 201 POST /auth/register "" \
    "$(jq --null-input --compact-output --arg email "$1" --arg password "$PASSWORD" '{name: "Prueba", $email, $password}')"
}

register "smoke-a-$RUN_ID@example.com"
register "smoke-b-$RUN_ID@example.com"
other_token="$(field .data.token)"

call 200 POST /auth/login "" \
  "$(jq --null-input --compact-output --arg email "smoke-a-$RUN_ID@example.com" --arg password "$PASSWORD" '{$email, $password}')"
token="$(field .data.token)"

call 201 POST /tasks "$token" '{"title":"Prueba de humo","priority":"HIGH"}'
task_id="$(field .data.id)"

call 404 GET "/tasks/$task_id" "$other_token"
call 404 PATCH "/tasks/$task_id/status" "$other_token" '{"status":"COMPLETED"}'
call 404 DELETE "/tasks/$task_id" "$other_token"

call 200 PATCH "/tasks/$task_id/status" "$token" '{"status":"IN_PROGRESS"}'
call 200 PATCH "/tasks/$task_id/status" "$token" '{"status":"COMPLETED"}'

processed=0
for _ in {1..20}; do
  call 200 GET "/reports?days=7" "$token"
  processed="$(field .data.events.processed)"
  [[ "$processed" == "2" ]] && break
  sleep 3
done
[[ "$processed" == "2" ]] || fail "el worker procesó $processed de 2 eventos"
[[ "$(field .data.summary.completedTasks)" == "1" ]] || fail "el reporte no refleja la tarea completada"
echo "ok     TASK_CREATED y TASK_COMPLETED procesados, y reporte correcto"

call 204 DELETE "/tasks/$task_id" "$token"
echo "Flujo completo verificado"
