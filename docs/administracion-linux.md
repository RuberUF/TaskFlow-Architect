# Despliegue tradicional en Linux con Nginx

Alternativa sin contenedores: Nginx sirve el frontend y reenvía `/api` a Node.js. La API y el worker corren como servicios de systemd con un usuario sin privilegios. Archivos de ejemplo en [`infrastructure/linux`](../infrastructure/linux).

Los comandos modifican el sistema: están pensados para un servidor, no para el equipo de desarrollo. Sustituye `tareas.example.com` por tu dominio.

## 1. Usuario de servicio

```bash
sudo useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/bin/nologin taskflow
id taskflow              # solo debe pertenecer a su propio grupo
sudo -l -U taskflow      # no debe tener permisos de sudo
```

No puede iniciar sesión, no tiene contraseña ni carpeta personal y no pertenece a `wheel` ni a `docker`.

## 2. Archivos y permisos

```bash
sudo install -d -o root -g root -m 0755 /srv/taskflow /srv/taskflow/api /srv/taskflow/worker /srv/taskflow/web
sudo install -d -o root -g taskflow -m 0750 /etc/taskflow
sudo install -o root -g taskflow -m 0640 backend/.env.example /etc/taskflow/api.env
sudo install -o root -g taskflow -m 0640 worker/.env.example /etc/taskflow/worker.env
```

| Ruta | Propietario | Modo | Motivo |
|---|---|---|---|
| `/srv/taskflow` | `root:root` | 0755 | El servicio lee su código, pero no puede modificarlo |
| `/etc/taskflow/*.env` | `root:taskflow` | 0640 | Los secretos solo los leen root y el servicio |

Edita los dos archivos con `sudoedit`. Usa `TRUST_PROXY_HOPS=1` y `CORS_ORIGINS=https://tareas.example.com`.

## 3. Código

```bash
(cd backend && npm ci && npm run build && npm prune --omit=dev)
(cd frontend && npm ci && npm run build)

sudo cp -r backend/{dist,node_modules,prisma,prisma.config.ts,package.json} /srv/taskflow/api/
sudo cp -r frontend/dist/. /srv/taskflow/web/
sudo cp -r worker/{app,requirements.txt,constraints.txt} /srv/taskflow/worker/
sudo python3 -m venv /srv/taskflow/worker/.venv
sudo /srv/taskflow/worker/.venv/bin/pip install -r /srv/taskflow/worker/requirements.txt
sudo chown -R root:root /srv/taskflow
```

`npm prune` quita las dependencias de desarrollo. Recupéralas con `npm ci`.

## 4. Servicios

```bash
sudo cp infrastructure/linux/taskflow-*.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now taskflow-api taskflow-worker
systemctl status taskflow-api taskflow-worker
journalctl -u taskflow-api -f
```

Las unidades eliminan todas las *capabilities*, montan el sistema en solo lectura y ocultan `/home`. `systemd-analyze security taskflow-api` muestra el resultado.

## 5. Nginx

```bash
sudo cp infrastructure/linux/nginx-taskflow.conf /etc/nginx/conf.d/taskflow.conf
sudo nginx -t && sudo systemctl reload nginx
```

En Arch, añade antes `include conf.d/*.conf;` dentro del bloque `http` de `/etc/nginx/nginx.conf`. El certificado debe existir; se puede obtener con Certbot.

La API y el worker escuchan en todas las interfaces, así que el cortafuegos debe permitir solo SSH, HTTP y HTTPS:

```bash
sudo ufw default deny incoming
sudo ufw allow OpenSSH
sudo ufw allow 80,443/tcp
sudo ufw enable
```

Permite SSH antes de activar el cortafuegos o perderás el acceso remoto.

## Mínimo privilegio, resumido

- El proceso no es root ni puede llegar a serlo (`NoNewPrivileges`).
- Un fallo en la aplicación no permite alterar el código desplegado.
- El worker no se publica en Nginx.
- Nginx sobrescribe `X-Forwarded-For`, de modo que el cliente no puede falsificar su IP.
