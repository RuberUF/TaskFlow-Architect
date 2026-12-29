#!/usr/bin/env bash
# Comprueba las dependencias y crea .env. Con --dev instala además lo necesario para las pruebas.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT_DIR/.env"
missing=0

require() {
  local command="$1" package="$2"
  if command -v "$command" >/dev/null; then
    printf '  ok     %s\n' "$command"
  else
    printf '  falta  %-8s sudo pacman -S %s\n' "$command" "$package"
    missing=1
  fi
}

create_env_file() {
  if [[ -e "$ENV_FILE" ]]; then
    echo ".env ya existe; no se modifica"
    return
  fi
  local line
  (
    umask 077
    while IFS= read -r line; do
      case "$line" in
        POSTGRES_PASSWORD= | JWT_SECRET= | WORKER_TOKEN=) printf '%s%s\n' "$line" "$(openssl rand -hex 32)" ;;
        *) printf '%s\n' "$line" ;;
      esac
    done <"$ROOT_DIR/.env.example" >"$ENV_FILE"
  )
  echo ".env creado con secretos aleatorios"
}

install_dev_dependencies() {
  (cd "$ROOT_DIR/backend" && npm ci && npm run generate)
  (cd "$ROOT_DIR/frontend" && npm ci)
  python3 -m venv "$ROOT_DIR/worker/.venv"
  (cd "$ROOT_DIR/worker" && .venv/bin/pip install --disable-pip-version-check -r requirements-dev.txt)
}

case "${1:-}" in
  "" | --dev) ;;
  *)
    echo "Uso: $0 [--dev]" >&2
    exit 2
    ;;
esac

echo "Dependencias:"
require docker docker
require curl curl
require jq jq
require openssl openssl
if [[ "${1:-}" == "--dev" ]]; then
  require node nodejs
  require npm npm
  require python3 python
fi
if command -v docker >/dev/null && ! docker compose version >/dev/null 2>&1; then
  echo "  falta  compose  sudo pacman -S docker-compose"
  missing=1
fi
((missing == 0)) || exit 1

create_env_file
if [[ "${1:-}" == "--dev" ]]; then
  install_dev_dependencies
fi

if docker info >/dev/null 2>&1; then
  echo "Listo. Siguiente paso: docker compose up --build"
else
  echo "Docker está instalado, pero no se puede usar desde esta sesión."
  echo "  Iniciar el servicio:        sudo systemctl start docker"
  echo "  Usarlo sin sudo (opcional): sudo usermod -aG docker \"\$USER\"  # equivale a dar acceso root"
fi
