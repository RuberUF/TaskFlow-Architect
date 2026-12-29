#!/usr/bin/env bash
# Ejecuta todas las comprobaciones con un PostgreSQL temporal y aislado.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
POSTGRES_IMAGE="postgres:18-alpine"
TEMP_DIR=""
CONTAINER_ID=""

fail() {
  printf 'Error: %s\n' "$1" >&2
  exit 1
}

cleanup() {
  if [[ -n "$CONTAINER_ID" ]]; then
    docker stop "$CONTAINER_ID" >/dev/null || true
  fi
  if [[ -n "$TEMP_DIR" ]]; then
    pg_ctl -D "$TEMP_DIR/data" -m immediate stop >/dev/null 2>&1 || true
    rm -rf -- "$TEMP_DIR"
  fi
}
trap cleanup EXIT

free_port() {
  node -e 'const s=require("node:net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})'
}

start_local_postgres() {
  local port
  port="$(free_port)"
  TEMP_DIR="$(mktemp -d)"
  initdb -D "$TEMP_DIR/data" -U postgres -A trust --no-sync >/dev/null
  pg_ctl -D "$TEMP_DIR/data" -w -l "$TEMP_DIR/postgres.log" \
    -o "-c listen_addresses=127.0.0.1 -c unix_socket_directories='' -p $port" start >/dev/null ||
    fail "no se pudo iniciar PostgreSQL temporal: $(tail -n 5 "$TEMP_DIR/postgres.log")"
  export TEST_DATABASE_URL="postgresql://postgres@127.0.0.1:$port/postgres"
}

start_docker_postgres() {
  CONTAINER_ID="$(docker run --rm --detach --env POSTGRES_HOST_AUTH_METHOD=trust \
    --publish 127.0.0.1::5432 "$POSTGRES_IMAGE")"
  local address
  address="$(docker port "$CONTAINER_ID" 5432/tcp)"
  for _ in {1..60}; do
    if docker exec "$CONTAINER_ID" pg_isready --quiet --host 127.0.0.1; then
      export TEST_DATABASE_URL="postgresql://postgres@$address/postgres"
      return
    fi
    sleep 0.5
  done
  fail "PostgreSQL no respondió dentro del contenedor de pruebas"
}

for command in node npm; do
  command -v "$command" >/dev/null || fail "falta '$command'. En Arch: sudo pacman -S nodejs npm"
done
[[ -d "$ROOT_DIR/backend/node_modules" && -d "$ROOT_DIR/frontend/node_modules" && -x "$ROOT_DIR/worker/.venv/bin/pytest" ]] ||
  fail "faltan dependencias de desarrollo. Ejecuta scripts/setup.sh --dev"

if [[ -n "${TEST_DATABASE_URL:-}" ]]; then
  echo "Usando el servidor indicado en TEST_DATABASE_URL"
elif command -v initdb >/dev/null && command -v pg_ctl >/dev/null; then
  start_local_postgres
elif docker info >/dev/null 2>&1; then
  start_docker_postgres
else
  fail "se necesita PostgreSQL (sudo pacman -S postgresql) o Docker en ejecución"
fi

echo "==> Backend"
cd "$ROOT_DIR/backend"
npm run typecheck
npm test
npm run test:integration

echo "==> Worker"
cd "$ROOT_DIR/worker"
.venv/bin/ruff check .
.venv/bin/pytest

echo "==> Frontend"
cd "$ROOT_DIR/frontend"
npm test
npm run build

echo "Todas las comprobaciones terminaron correctamente"
