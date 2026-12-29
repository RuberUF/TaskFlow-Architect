#!/usr/bin/env bash
# Atajos para el entorno local con Docker Compose.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

usage() {
  cat <<USAGE
Uso: $0 <comando>
  up      construye y levanta los servicios, y espera a que estén sanos
  down    detiene los servicios y conserva los datos
  status  muestra el estado de los contenedores
  logs    sigue los registros (opcional: nombre del servicio)
  seed    crea un usuario y tareas de demostración
USAGE
}

command -v docker >/dev/null || { echo "Error: falta docker (sudo pacman -S docker docker-compose)" >&2; exit 1; }
docker info >/dev/null 2>&1 || { echo "Error: Docker no responde. Prueba: sudo systemctl start docker" >&2; exit 1; }
[[ -f .env ]] || { echo "Error: falta .env. Ejecuta ./scripts/setup.sh" >&2; exit 1; }

case "${1:-}" in
  up)
    docker compose up --build --detach --wait
    docker compose ps
    ;;
  down) docker compose down ;;
  status) docker compose ps ;;
  logs) docker compose logs --follow --tail 100 "${@:2}" ;;
  seed) docker compose exec -e LOG_LEVEL=warn api node dist/scripts/seed.js ;;
  *)
    usage >&2
    exit 2
    ;;
esac
