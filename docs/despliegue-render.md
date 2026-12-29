# Despliegue gratuito en Render

La configuración está en [`render.yaml`](../render.yaml). Esta guía no se ha ejecutado contra una cuenta real: el archivo se preparó a partir de la documentación de Render, consultada en diciembre de 2026.

| Servicio | Tipo | Carpeta |
|---|---|---|
| `taskflow-architect-web` | Static Site | `frontend` |
| `taskflow-architect-api` | Web Service, Docker | `backend` |
| `taskflow-architect-worker` | Web Service, Docker | `worker` |
| `taskflow-db` | Render Postgres | |

## 1. Subir el proyecto a GitHub

```bash
git status --short                 # .env no debe aparecer
git add .
git diff --cached --name-only | grep -E '(^|/)\.env$' && echo "ALTO: hay un .env preparado"
git commit -m "TaskFlow Architect"
git push -u origin main
```

## 2. Conectar el repositorio y crear los servicios

1. En Render: **New > Blueprint**.
2. Autoriza el acceso a GitHub y elige el repositorio. Render detecta `render.yaml`.
3. Render pide las variables marcadas con `sync: false`. Escribe las direcciones previstas:

| Servicio | Variable | Valor |
|---|---|---|
| `taskflow-architect-api` | `WORKER_URL` | `https://taskflow-architect-worker.onrender.com` |
| `taskflow-architect-api` | `CORS_ORIGINS` | `https://taskflow-architect-web.onrender.com` |
| `taskflow-architect-web` | `VITE_API_URL` | `https://taskflow-architect-api.onrender.com` |

4. Aplica el Blueprint. Render crea la base de datos y los tres servicios.
5. Si un nombre ya estaba ocupado, Render añade un sufijo a la dirección. Compara cada URL real con la tabla, corrige la variable en **Environment** y vuelve a desplegar ese servicio. `VITE_API_URL` se incrusta al compilar, así que exige un nuevo despliegue del frontend.

`DATABASE_URL`, `JWT_SECRET` y `WORKER_TOKEN` se rellenan solas: la primera desde la base de datos, las otras con valores aleatorios. El worker copia `WORKER_TOKEN` de la API.

## Alternativa: creación manual

Usa la misma región en todos los servicios.

1. **Base de datos.** New > Postgres, plan Free, versión 18. Copia la *Internal Database URL*.
2. **Worker.** New > Web Service, runtime Docker, *Root Directory* `worker`, plan Free, *Health Check Path* `/health`.
3. **Backend.** New > Web Service, runtime Docker, *Root Directory* `backend`, plan Free, *Health Check Path* `/api/health`.
4. **Frontend.** New > Static Site, *Root Directory* `frontend`, comando `npm ci && npm run build`, *Publish Directory* `dist`. Añade una regla *Rewrite* de `/*` a `/index.html`.

| Servicio | Variables |
|---|---|
| Backend | `DATABASE_URL`, `JWT_SECRET`, `WORKER_TOKEN`, `WORKER_URL`, `CORS_ORIGINS`, `TRUST_PROXY_HOPS=1` |
| Worker | `DATABASE_URL`, `WORKER_TOKEN` (el mismo valor que en el backend) |
| Frontend | `VITE_API_URL`, `NODE_VERSION=24` |

Genera cada secreto con `openssl rand -hex 32`. No definas `PORT`: lo asigna Render y ambos servicios lo leen.

## 3. Migraciones

La imagen del backend ejecuta `prisma migrate deploy` antes de arrancar. Se hace así porque los comandos previos al despliegue y la consola no están disponibles en el plan gratuito. Si una migración falla, el servicio no arranca y el error aparece en sus registros.

## 4. Verificar el despliegue

```bash
export API_URL=https://taskflow-architect-api.onrender.com
export WORKER_URL=https://taskflow-architect-worker.onrender.com
export WEB_URL=https://taskflow-architect-web.onrender.com

./scripts/health-check.sh    # espera hasta 90 s por servicio
./scripts/smoke-test.sh      # crea dos usuarios de prueba y recorre el flujo completo
```

Después abre `WEB_URL`, regístrate, crea una tarea y complétala. En los registros de `taskflow-architect-worker` debe aparecer `notificación simulada`.

| Síntoma | Causa probable |
|---|---|
| El navegador muestra un error de CORS | `CORS_ORIGINS` no coincide con la URL del frontend |
| El frontend no conecta | `VITE_API_URL` es incorrecta o no se volvió a desplegar |
| El reporte devuelve 503 durante minutos | `WORKER_URL` es incorrecta o los tokens no coinciden |
| La API no arranca | Falta una variable. El registro indica cuál |

## Límites del plan gratuito

- **Suspensión.** Un servicio web se detiene tras 15 minutos sin tráfico y tarda alrededor de un minuto en volver.
- **Base de datos.** 1 GB, una por workspace, sin copias de seguridad. Caduca a los 30 días de crearse y se borra 14 días después si no se contrata un plan.
- **Horas.** 750 al mes compartidas por todos los servicios web gratuitos del workspace. Al agotarse, se suspenden hasta el mes siguiente.
- **Red privada.** Un servicio web gratuito no puede recibir tráfico privado. Por eso la API llama al worker por su URL pública con HTTPS y token.
- **Disco efímero.** Ningún servicio guarda datos en disco.

## Cómo se gestionan los arranques en frío

- La creación de tareas no espera al worker. La petición que lo despierta puede agotar su tiempo, pero el evento queda guardado y se procesa en el siguiente barrido.
- El frontend avisa si una respuesta tarda más de 4 segundos y reintenta el reporte cada 10 segundos, hasta seis veces.
- Si la API se suspende con eventos pendientes, se procesan cuando alguien vuelve a usarla.

`TRUST_PROXY_HOPS=1` es un valor prudente: impide falsificar la IP, pero si hay más proxies delante, varios usuarios podrían compartir el límite de intentos. Render no documenta ese número en las páginas consultadas.
