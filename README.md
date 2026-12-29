# TaskFlow Architect

Gestor de tareas personales formado por tres servicios: una API en Node.js, un worker en Python que procesa eventos y genera reportes, y un frontend en React. La API y el worker se comunican mediante un *transactional outbox* sobre PostgreSQL, sin cola de mensajes externa.

- [Inicio rápido](#inicio-rápido)
- [Arquitectura](#arquitectura-general)
- [Endpoints](#documentación-de-endpoints)
- [Decisiones de arquitectura](#decisiones-de-arquitectura)
- Guías: [Render](docs/despliegue-render.md) · [AWS](docs/arquitectura-aws.md) · [Linux y Nginx](docs/administracion-linux.md)

## Inicio rápido

Requisitos: Docker con Docker Compose, `curl`, `jq` y `openssl`. En Arch Linux se instalan como indica [esta sección](#instalación-en-arch-linux).

```bash
# 1. Descargar el proyecto
git clone https://github.com/RuberUF/TaskFlow-Architect.git
cd TaskFlow-Architect

# 2. Iniciar Docker
sudo systemctl start docker

# 3. Crear .env con secretos aleatorios (solo la primera vez)
./scripts/setup.sh

# 4. Construir y arrancar todo
sudo docker compose up --build
```

Cuando los contenedores estén listos, abre **http://localhost:8080** y crea una cuenta. La terminal queda mostrando los registros; añade `-d` al último comando para arrancar en segundo plano.

| Acción | Comando |
|---|---|
| Comprobar que todo responde | `./scripts/health-check.sh` |
| Probar el flujo completo | `./scripts/smoke-test.sh` |
| Crear un usuario y tareas de demostración | `sudo docker compose exec api node dist/scripts/seed.js` |
| Ver el estado | `sudo docker compose ps` |
| Ver los registros | `sudo docker compose logs -f` |
| Detener y conservar los datos | `sudo docker compose down` |
| Volver a arrancar | `sudo docker compose up -d` |

`sudo` no hace falta si tu usuario pertenece al grupo `docker`.

## Descripción del problema

Cuando se crea o se completa una tarea deben ocurrir cosas adicionales, como enviar una notificación. Hacerlo dentro de la petición HTTP acopla la API a un servicio que puede estar caído. Hacerlo después, sin más, permite que la tarea se guarde y el aviso se pierda si el proceso muere entre ambos pasos.

El despliegue añade otra restricción: en el plan gratuito de Render no hay workers permanentes y los servicios se suspenden tras 15 minutos sin tráfico. El consumidor de eventos estará dormido buena parte del tiempo.

## Solución propuesta

La API guarda la tarea y su evento en la misma transacción. Después avisa al worker por HTTP sin esperar la respuesta. Si el aviso falla, el evento sigue en PostgreSQL como `PENDING` y un barrido periódico de la API pide su procesamiento más tarde.

## Características

- Registro e inicio de sesión con JWT.
- Creación, consulta, edición, borrado y cambio de estado de tareas, con filtros y paginación.
- Aislamiento por usuario en todas las consultas.
- Eventos `TASK_CREATED` y `TASK_COMPLETED` con reintentos y espera exponencial.
- Reporte con totales, porcentaje de finalización, tiempo medio de resolución y tareas creadas por día.
- Interfaz adaptable con estados de carga, vacío y error.

## Tecnologías utilizadas

| Parte | Tecnologías |
|---|---|
| API | Node.js 24, TypeScript, Express 5, Prisma 7, Zod, jsonwebtoken, bcryptjs, Pino, Vitest |
| Worker | Python 3.14, FastAPI, Pydantic, SQLAlchemy Core, psycopg 3, pytest |
| Frontend | React 19, TypeScript, Vite, CSS sin librerías |
| Datos | PostgreSQL 18 |
| Infraestructura | Docker Compose, Nginx, Render Blueprint, Terraform |

## Arquitectura general

```mermaid
flowchart LR
  SPA["Frontend<br/>React"] -->|"JSON + JWT"| API["API<br/>Express"]
  API -->|"tarea + evento<br/>en una transacción"| DB[("PostgreSQL")]
  API -.->|"aviso y barrido<br/>token de servicio"| WK["Worker<br/>FastAPI"]
  API -->|"GET /reports"| WK
  WK -->|"bloquea y marca eventos<br/>lee métricas"| DB
```

Diagramas completos, en Mermaid y en formato editable para diagrams.net:

| Diagrama | Mermaid | draw.io |
|---|---|---|
| Arquitectura lógica | [.mmd](infrastructure/diagrams/arquitectura-logica.mmd) | [.drawio](infrastructure/diagrams/arquitectura-logica.drawio) |
| Despliegue en Render | [.mmd](infrastructure/diagrams/arquitectura-despliegue.mmd) | [.drawio](infrastructure/diagrams/arquitectura-despliegue.drawio) |

## Estructura del proyecto

```text
backend/
  prisma/                 esquema y migraciones
  src/domain/             entidades, Email, fábrica de eventos, contratos de repositorio
  src/application/        casos de uso e interfaces que necesitan
  src/infrastructure/     Prisma, bcrypt, JWT, cliente del worker, configuración
  src/presentation/       rutas, controladores, middlewares, validadores
  src/container.ts        raíz de composición
  tests/                  unitarias e integración
worker/
  app/processor.py        bloqueo, resultado y reintentos de eventos
  app/notifications.py    un manejador por tipo de evento
  app/reports.py          consultas de métricas
  tests/
frontend/
  src/api/                cliente HTTP y tipos
  src/features/           auth, tasks, reports
infrastructure/           diagrams, linux, terraform
scripts/                  setup, local, test, health-check, smoke-test
docs/                     guías de despliegue
```

## Responsabilidad de cada servicio

| Servicio | Hace | No hace |
|---|---|---|
| API | Autentica, valida, aplica reglas de negocio, escribe tareas y eventos, migra el esquema | Procesar eventos ni calcular métricas |
| Worker | Procesa eventos, simula notificaciones, calcula reportes | Autenticar usuarios ni modificar tareas |
| Frontend | Presenta datos y gestiona la sesión del navegador | Hablar con el worker o conocer su token |

## Aplicación de SOLID

| Principio | Dónde se ve |
|---|---|
| Responsabilidad única | Un caso de uso por clase. `TaskController` traduce HTTP, `ChangeTaskStatus` decide y `PrismaTaskRepository` persiste |
| Abierto/cerrado | En el worker, un tipo de evento nuevo se añade como función y entrada en `EVENT_HANDLERS`, sin tocar `EventProcessor` (además del enum y su migración) |
| Sustitución de Liskov | Los casos de uso funcionan igual con los repositorios de Prisma y con los de memoria de `tests/support/fakes.ts` |
| Segregación de interfaces | `OutboxWriter` y `OutboxReader`, `TokenIssuer` y `TokenVerifier`: cada consumidor recibe solo lo que usa. `WorkerClient` implementa tres interfaces pequeñas |
| Inversión de dependencias | `domain` y `application` no importan Prisma, Express ni `fetch`. Las implementaciones se eligen en `container.ts` |

## Patrones de diseño y justificación

| Patrón | Ubicación | Problema que resuelve |
|---|---|---|
| Repository | `domain/repositories`, `infrastructure/repositories` | Probar reglas sin base de datos. Las firmas exigen `userId`, así que no existe un método para leer una tarea sin indicar su dueño |
| Unit of Work | `PrismaUnitOfWork` | Guardar tarea y evento en una transacción sin que el caso de uso conozca Prisma |
| Dependency Injection | Constructores y `container.ts` | Sustituir implementaciones en pruebas. Se hace a mano: no hay suficientes objetos para justificar un contenedor |
| Factory | `TaskEventFactory` | Un solo lugar conoce el contrato de los eventos y garantiza que `TASK_COMPLETED` lleve `completedAt` |
| Transactional Outbox | `outbox_events`, `EventProcessor` | No perder eventos cuando el worker no responde |

## Flujo de autenticación

1. `POST /api/auth/register` normaliza el correo, calcula el hash con bcrypt (coste 12) y devuelve un token.
2. `POST /api/auth/login` compara siempre contra un hash, incluso si el correo no existe, para que el tiempo de respuesta no revele qué cuentas hay. El mensaje de error es el mismo en ambos casos.
3. El JWT se firma con HS256, lleva solo el id del usuario y caduca según `JWT_EXPIRES_IN`.
4. `authenticate` verifica firma, emisor y caducidad, y los controladores pasan ese id a los casos de uso.
5. El frontend guarda el token en `sessionStorage`. Ante un 401 lo borra y vuelve al inicio de sesión.

Registro e inicio de sesión comparten un límite de 30 intentos por IP cada 15 minutos.

## Flujo de procesamiento de eventos

```mermaid
sequenceDiagram
  participant C as Cliente
  participant A as API
  participant D as PostgreSQL
  participant W as Worker
  C->>A: POST /api/tasks
  A->>D: BEGIN, INSERT tarea, INSERT evento, COMMIT
  A-->>C: 201
  A-)W: POST /events (sin esperar)
  W->>D: SELECT ... FOR UPDATE
  W->>W: notificación simulada
  W->>D: status = PROCESSED
  Note over A,W: Si el aviso falla, el evento sigue PENDING
  loop cada OUTBOX_SWEEP_INTERVAL_MS
    A->>D: ¿hay eventos vencidos?
    A->>W: POST /process, solo si los hay
    W->>D: FOR UPDATE SKIP LOCKED, uno a uno
  end
```

- **Sin duplicados.** La fila queda bloqueada mientras se procesa. Una segunda entrega espera, ve `PROCESSED` y no repite la notificación.
- **Reintentos.** Un fallo guarda `last_error`, aumenta `attempts` y aplaza el evento 30 s, 60 s, 120 s y 240 s. Al quinto intento pasa a `FAILED`.
- **Aislamiento.** Cada evento usa su propia transacción: uno defectuoso no frena al resto.
- **Datos de confianza.** `POST /events` solo usa el `id` recibido. El contenido procesado es el que está en la base de datos.

La garantía es *al menos una vez*. Si el worker muere después de notificar y antes del `COMMIT`, la notificación se repetirá. Con un proveedor real se enviaría el id del evento como clave de idempotencia.

Para reactivar eventos fallidos tras corregir la causa:

```sql
UPDATE outbox_events SET status = 'PENDING', attempts = 0, available_at = now() WHERE status = 'FAILED';
```

## Esquema de base de datos

```mermaid
erDiagram
  users ||--o{ tasks : "tiene"
  users ||--o{ outbox_events : "origina"
  users {
    uuid id PK
    varchar name
    varchar email UK
    varchar password_hash
    timestamptz created_at
  }
  tasks {
    uuid id PK
    varchar title
    varchar description
    task_status status
    task_priority priority
    timestamptz created_at
    timestamptz updated_at
    timestamptz completed_at
    uuid user_id FK
  }
  outbox_events {
    uuid id PK
    outbox_event_type type
    uuid task_id
    uuid user_id FK
    jsonb payload
    outbox_event_status status
    int attempts
    varchar last_error
    timestamptz created_at
    timestamptz available_at
    timestamptz processed_at
  }
```

- `outbox_events.task_id` no es clave foránea a propósito: borrar una tarea no debe borrar un evento pendiente.
- Restricciones `CHECK`: `completed_at` existe solo si la tarea está completada, `processed_at` solo si el evento está procesado, el correo está en minúsculas y el título no está vacío.
- Índices: `(user_id, created_at)` y `(user_id, status, created_at)` para los listados, `(status, available_at)` para buscar eventos vencidos y `(user_id, status)` para contarlos en el reporte.

## Instalación en Arch Linux

```bash
sudo pacman -S --needed git docker docker-compose docker-buildx curl jq openssl
sudo systemctl start docker
```

Si tu usuario no está en el grupo `docker`, antepón `sudo` a los comandos de Docker. Añadirlo al grupo equivale a darle acceso de administrador.

Solo para desarrollar o ejecutar las pruebas:

```bash
sudo pacman -S --needed nodejs npm python postgresql
./scripts/setup.sh --dev
```

`postgresql` se usa para crear un servidor temporal durante las pruebas. No hace falta activar su servicio.

## Ejecución con Docker Compose

```bash
./scripts/setup.sh            # comprueba dependencias y crea .env con secretos aleatorios
docker compose up --build
```

| Servicio | Dirección |
|---|---|
| Aplicación | http://localhost:8080 |
| API | http://localhost:3000/api/health |
| Worker | http://localhost:8000/health |

Los puertos se publican solo en `127.0.0.1`. La API aplica las migraciones al arrancar y Prisma usa un bloqueo para que dos instancias no migren a la vez.

```bash
./scripts/health-check.sh     # estado de los tres servicios
./scripts/smoke-test.sh       # flujo completo, incluido el aislamiento entre usuarios
./scripts/local.sh seed       # usuario y tareas de demostración; muestra la contraseña generada
./scripts/local.sh down       # detiene y conserva los datos
```

Si las descargas fallan al construir, pero el equipo tiene conexión, pon `BUILD_NETWORK=host` en `.env`.

## Variables de entorno

Compose lee el `.env` de la raíz. Cada servicio tiene además su `.env.example` para ejecutarlo por separado.

| Servicio | Variable | Obligatoria | Uso |
|---|---|---|---|
| API | `DATABASE_URL` | sí | Conexión a PostgreSQL |
| API | `JWT_SECRET` | sí | Firma de tokens, mínimo 32 caracteres |
| API | `WORKER_URL` | sí | Dirección del worker |
| API | `WORKER_TOKEN` | sí | Token de servicio, mínimo 32 caracteres |
| API | `CORS_ORIGINS` | sí | Orígenes permitidos, separados por comas |
| API | `PORT` | 3000 | Puerto |
| API | `JWT_EXPIRES_IN` | 2h | Vigencia del token |
| API | `BCRYPT_ROUNDS` | 12 | Coste de bcrypt |
| API | `WORKER_TIMEOUT_MS` | 10000 | Espera máxima al worker |
| API | `OUTBOX_SWEEP_INTERVAL_MS` | 60000 | Frecuencia del barrido (15000 en Compose) |
| API | `TRUST_PROXY_HOPS` | 0 | Proxies delante de la API, para obtener la IP real |
| API | `AUTH_RATE_LIMIT` | 30 | Intentos de autenticación por IP cada 15 minutos |
| API | `LOG_LEVEL` | info | Nivel de registro |
| API (imagen) | `RUN_MIGRATIONS` | true | Aplica migraciones al arrancar |
| Worker | `DATABASE_URL` | sí | Conexión propia a la misma base de datos |
| Worker | `WORKER_TOKEN` | sí | Igual que en la API |
| Worker | `PORT`, `LOG_LEVEL` | 8000, INFO | Puerto y nivel de registro |
| Worker | `BATCH_SIZE` | 50 | Eventos máximos por llamada a `/process` |
| Worker | `MAX_ATTEMPTS` | 5 | Intentos antes de `FAILED` |
| Worker | `RETRY_BASE_SECONDS` | 30 | Primera espera entre reintentos |
| Frontend | `VITE_API_URL` | vacía | URL pública de la API. Es visible en el navegador |

La API y el worker no arrancan si falta una variable obligatoria o un secreto es demasiado corto.

## Ejecución de pruebas

```bash
./scripts/test.sh
```

Crea un PostgreSQL temporal, ejecuta todo y lo elimina. Usa los binarios locales de PostgreSQL o, si no están, un contenedor.

| Suite | Pruebas | Qué cubre |
|---|---|---|
| API, unitarias | 36 | Casos de uso con repositorios en memoria, validadores y configuración |
| API, integración | 16 | Endpoints contra PostgreSQL y un worker simulado: concurrencia, worker caído, errores y CORS |
| Worker | 33 | Eventos, idempotencia con entregas simultáneas, reintentos, métricas y seguridad |
| Frontend | 15 | Sesión, tareas, reporte y fallos de conexión |

Las pruebas del worker crean su base de datos con las migraciones de `backend/prisma`, de modo que un cambio de esquema incompatible las hace fallar.

## Documentación de endpoints

Las respuestas correctas llevan `data`. Los errores tienen siempre esta forma:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Los datos enviados no son válidos",
    "details": [{ "field": "title", "message": "El título es obligatorio" }]
  }
}
```

| Método y ruta | Autenticación | Éxito | Errores propios |
|---|---|---|---|
| `POST /api/auth/register` | no | 201 | 400, 409, 429 |
| `POST /api/auth/login` | no | 200 | 400, 401, 429 |
| `GET /api/auth/me` | JWT | 200 | 401 |
| `POST /api/tasks` | JWT | 201 | 400, 401 |
| `GET /api/tasks` | JWT | 200 | 400, 401 |
| `GET /api/tasks/:id` | JWT | 200 | 400, 401, 404 |
| `PATCH /api/tasks/:id` | JWT | 200 | 400, 401, 404 |
| `PATCH /api/tasks/:id/status` | JWT | 200 | 400, 401, 404, 409 |
| `DELETE /api/tasks/:id` | JWT | 204 | 400, 401, 404 |
| `GET /api/reports?days=30` | JWT | 200 | 400, 401, 503 |
| `GET /api/health` | no | 200 | 503 |

| Código | `error.code` | Significado |
|---|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_JSON` | Datos o JSON no válidos |
| 401 | `UNAUTHORIZED` | Credenciales incorrectas, o token ausente, alterado o caducado |
| 404 | `NOT_FOUND` | No existe, o pertenece a otro usuario |
| 409 | `CONFLICT` | Correo repetido, o la tarea cambió de estado a la vez |
| 413 | `PAYLOAD_TOO_LARGE` | Cuerpo de más de 32 kB |
| 415 | `BAD_REQUEST` | Codificación no admitida |
| 429 | `TOO_MANY_REQUESTS` | Límite de intentos superado |
| 500 | `INTERNAL_ERROR` | Error no previsto. El detalle queda solo en los registros |
| 503 | `REPORT_UNAVAILABLE` | El worker no responde |

Una tarea ajena devuelve 404 y no 403 para no confirmar que existe.

### Ejemplos

```bash
API=http://localhost:3000/api

curl -s $API/auth/register -H 'Content-Type: application/json' \
  -d '{"name":"Ana","email":"ana@example.com","password":"una-clave-larga"}'

TOKEN=$(curl -s $API/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"ana@example.com","password":"una-clave-larga"}' | jq -r .data.token)

TASK_ID=$(curl -s $API/tasks -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"title":"Preparar informe","description":"Versión final","priority":"HIGH"}' | jq -r .data.id)

curl -s "$API/tasks?status=PENDING&priority=HIGH&page=1&pageSize=20" -H "Authorization: Bearer $TOKEN"

curl -s -X PATCH $API/tasks/$TASK_ID -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"title":"Preparar informe anual"}'

curl -s -X PATCH $API/tasks/$TASK_ID/status -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"status":"COMPLETED"}'

curl -s "$API/reports?days=7" -H "Authorization: Bearer $TOKEN"

curl -s -o /dev/null -w '%{http_code}\n' -X DELETE $API/tasks/$TASK_ID -H "Authorization: Bearer $TOKEN"
```

`days` admite de 1 a 90 y afecta solo a `createdByDay`. El resto de métricas cubre todas las tareas del usuario.

### Endpoints internos del worker

Requieren `Authorization: Bearer $WORKER_TOKEN`, salvo `/health`.

| Ruta | Función | Respuestas |
|---|---|---|
| `GET /health` | Estado del servicio y de la base de datos | 200, 503 |
| `POST /events` | Procesa un evento concreto del outbox | 200, 401, 404, 422, 503 |
| `POST /process` | Procesa los eventos vencidos | 200, 401, 503 |
| `GET /reports?userId=&days=` | Reporte de un usuario | 200, 401, 422, 503 |

## Despliegue gratuito en Render

`render.yaml` define el sitio estático, los dos servicios web y la base de datos. La guía paso a paso está en [docs/despliegue-render.md](docs/despliegue-render.md).

## Arquitectura propuesta en AWS

ECS Fargate detrás de un ALB, con RDS y Secrets Manager. El diseño, los costes y el procedimiento están en [docs/arquitectura-aws.md](docs/arquitectura-aws.md), y el código en [infrastructure/terraform](infrastructure/terraform). Es demostrativo: pasa `terraform validate`, pero no se ha desplegado.

## Decisiones de arquitectura

- **PostgreSQL como cola.** Los eventos deben guardarse junto a la tarea, y `FOR UPDATE SKIP LOCKED` permite varios consumidores sin añadir infraestructura. Con el volumen de esta aplicación, RabbitMQ o Redis solo sumarían un servicio más que operar.
- **La API inicia el procesamiento.** Un worker que consulta en bucle no funciona si la plataforma lo suspende. Una petición HTTP, en cambio, lo despierta. La API comprueba antes si hay trabajo para no mantenerlo activo sin motivo.
- **Reportes calculados al consultarlos.** Salen de `tasks` con SQL, no de contadores actualizados por eventos. Así son correctos aunque haya eventos pendientes.
- **Los reportes pasan por la API.** El navegador no conoce el worker ni su token, y el id del usuario sale del JWT.
- **Prisma en la API, SQLAlchemy Core en el worker.** Prisma aporta tipos y migraciones. El worker necesita bloqueos y agregaciones que se leen mejor como SQL parametrizado.
- **Un solo dueño del esquema.** Solo la API migra. El worker depende de las tablas, pero no las modifica.
- **Entidad `Task` inmutable.** Reglas como «completar fija `completedAt`» viven en un lugar y las respalda un `CHECK` en la base de datos.
- **Escritura condicional al cambiar de estado.** El `UPDATE` exige que el estado siga siendo el leído. Dos cierres simultáneos producen un solo `TASK_COMPLETED`.
- **bcryptjs.** Es JavaScript puro y evita compilar módulos nativos en la imagen. A cambio es más lento que la versión nativa.
- **Frontend sin librería de estado ni de componentes.** `useState` y `<dialog>` nativo cubren lo necesario.

## Trade-offs y limitaciones

| Decisión | Ventaja | Coste |
|---|---|---|
| Base de datos compartida | Reportes siempre al día y sin sincronización | API y worker quedan acoplados al esquema |
| Outbox con HTTP | Sin servicios adicionales ni de pago | Si el aviso falla, el evento espera al siguiente barrido |
| Barrido dentro de la API | No requiere un planificador externo | Si la API está suspendida, tampoco hay barrido |
| JWT sin estado | No consulta la base de datos en cada petición | Un token robado vale hasta que caduca. Cerrar sesión solo lo borra del navegador |
| Token en `sessionStorage` | Simple y sin CSRF | Una vulnerabilidad XSS podría leerlo. Lo mitigan una CSP estricta y la caducidad corta |
| Métricas en tiempo real | Sin datos obsoletos | El coste crece con las tareas de cada usuario |
| Límite de intentos en memoria | Sin Redis | Se reinicia con el proceso y no se comparte entre instancias |

### Limitaciones conocidas

- Las notificaciones son registros JSON, no correos.
- El registro no verifica el correo ni permite recuperar la contraseña.
- `outbox_events` no se purga.
- Los días del reporte se calculan en UTC.
- Un evento puede notificarse dos veces si el worker muere en el instante previo al `COMMIT`.
- API y worker usan el mismo usuario de PostgreSQL en Compose y en Render.
- La imagen de la API ronda los 730 MB porque incluye la CLI de Prisma para migrar.
- En Render se aplican además los límites del plan gratuito, descritos en su guía.

## Mejoras futuras

- Verificación de correo y recuperación de contraseña.
- Revocación de sesiones con tokens de refresco.
- Fechas límite y etiquetas en las tareas.
- Vista materializada para las métricas si el volumen lo exige.

## Qué mejoraría con una semana adicional

1. Integración continua que ejecute `scripts/test.sh`, construya las imágenes y pase `smoke-test.sh`.
2. Un usuario de PostgreSQL para el worker con `SELECT` en `tasks` y `SELECT, UPDATE` en `outbox_events`.
3. Separar las migraciones en su propia imagen para reducir la de la API.
4. Un identificador de correlación que una los registros de la API y del worker.
5. Purga de eventos procesados y una alerta cuando aparezca alguno en `FAILED`.
6. Pruebas de navegador para los flujos principales.

## Licencia

[MIT](LICENSE)
