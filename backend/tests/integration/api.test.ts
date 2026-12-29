import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { type Container, createContainer } from '../../src/container.js';
import { loadEnv } from '../../src/infrastructure/config/env.js';
import { createPrismaClient } from '../../src/infrastructure/database/prisma-client.js';
import { createLogger } from '../../src/infrastructure/logging/logger.js';
import { startFakeWorker } from '../support/fake-worker.js';

const WORKER_TOKEN = 'token-de-servicio-solo-para-pruebas';
const ORIGIN = 'http://localhost:5173';
const REPORT = {
  generatedAt: '2026-01-01T00:00:00Z',
  periodDays: 7,
  summary: {
    totalTasks: 1,
    pendingTasks: 1,
    inProgressTasks: 0,
    completedTasks: 0,
    completionPercentage: 0,
    averageResolutionSeconds: null,
  },
  createdByDay: [{ date: '2026-01-01', count: 1 }],
  events: { pending: 0, processed: 1, failed: 0 },
};

const databaseUrl = inject('databaseUrl');
const prisma = createPrismaClient(databaseUrl);
const containers: Container[] = [];
let worker: Awaited<ReturnType<typeof startFakeWorker>>;
let app: Container['app'];

function buildContainer(overrides: Record<string, string> = {}): Container {
  const env = loadEnv({
    DATABASE_URL: databaseUrl,
    JWT_SECRET: 'secreto-jwt-exclusivo-de-las-pruebas',
    BCRYPT_ROUNDS: '4',
    CORS_ORIGINS: ORIGIN,
    WORKER_URL: worker.url,
    WORKER_TOKEN,
    WORKER_TIMEOUT_MS: '1000',
    AUTH_RATE_LIMIT: '1000',
    ...overrides,
  });
  const container = createContainer(env, createLogger('silent'));
  containers.push(container);
  return container;
}

async function signUp(email = 'ana@example.com') {
  const response = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Ana', email, password: 'secreta-123' })
    .expect(201);
  return { id: response.body.data.user.id as string, auth: `Bearer ${response.body.data.token}` };
}

async function createTask(auth: string, body: object = { title: 'Informe' }) {
  const response = await request(app).post('/api/tasks').set('Authorization', auth).send(body).expect(201);
  return response.body.data as { id: string; completedAt: string | null };
}

beforeAll(async () => {
  worker = await startFakeWorker();
  app = buildContainer().app;
});

beforeEach(async () => {
  await prisma.user.deleteMany();
  worker.requests.length = 0;
  worker.reply.status = 200;
  worker.reply.body = {};
});

afterAll(async () => {
  await Promise.all(containers.map((container) => container.close()));
  await prisma.$disconnect();
  await worker.close();
});

describe('autenticación', () => {
  it('registra, inicia sesión y devuelve el perfil sin exponer el hash', async () => {
    await signUp();
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ANA@example.com', password: 'secreta-123' })
      .expect(200);
    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${login.body.data.token}`)
      .expect(200);

    expect(me.body.data).toMatchObject({ name: 'Ana', email: 'ana@example.com' });
    expect(JSON.stringify([login.body, me.body])).not.toMatch(/hash/i);
    const stored = await prisma.user.findFirstOrThrow();
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$/);
  });

  it('responde 409 ante un correo repetido', async () => {
    await signUp();
    const response = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Otra', email: 'ana@example.com', password: 'secreta-123' })
      .expect(409);
    expect(response.body.error.code).toBe('CONFLICT');
  });

  it('responde 401 con credenciales incorrectas, sin token, o con un token alterado o caducado', async () => {
    await signUp();
    await request(app).post('/api/auth/login').send({ email: 'ana@example.com', password: 'mala' }).expect(401);
    await request(app).get('/api/tasks').expect(401);
    await request(app).get('/api/tasks').set('Authorization', 'Bearer a.b.c').expect(401);

    const shortLived = buildContainer({ JWT_EXPIRES_IN: '0s' });
    const login = await request(shortLived.app)
      .post('/api/auth/login')
      .send({ email: 'ana@example.com', password: 'secreta-123' });
    await request(app).get('/api/tasks').set('Authorization', `Bearer ${login.body.data.token}`).expect(401);
  });

  it('limita los intentos de autenticación', async () => {
    const limited = buildContainer({ AUTH_RATE_LIMIT: '2' });
    const attempt = () => request(limited.app).post('/api/auth/login').send({ email: 'x@example.com', password: 'mala' });
    await attempt().expect(401);
    await attempt().expect(401);
    const blocked = await attempt().expect(429);
    expect(blocked.body.error.code).toBe('TOO_MANY_REQUESTS');
  });
});

describe('tareas', () => {
  it('completa el ciclo de creación, consulta, edición, cierre y borrado', async () => {
    const { auth } = await signUp();
    const task = await createTask(auth, { title: ' Informe ', priority: 'HIGH' });

    const fetched = await request(app).get(`/api/tasks/${task.id}`).set('Authorization', auth).expect(200);
    expect(fetched.body.data).toMatchObject({ title: 'Informe', priority: 'HIGH', status: 'PENDING' });

    const edited = await request(app)
      .patch(`/api/tasks/${task.id}`)
      .set('Authorization', auth)
      .send({ description: 'Con anexos' })
      .expect(200);
    expect(edited.body.data).toMatchObject({ title: 'Informe', description: 'Con anexos' });

    const completed = await request(app)
      .patch(`/api/tasks/${task.id}/status`)
      .set('Authorization', auth)
      .send({ status: 'COMPLETED' })
      .expect(200);
    expect(completed.body.data.completedAt).not.toBeNull();

    await request(app).delete(`/api/tasks/${task.id}`).set('Authorization', auth).expect(204);
    await request(app).get(`/api/tasks/${task.id}`).set('Authorization', auth).expect(404);
  });

  it('filtra y pagina', async () => {
    const { auth } = await signUp();
    await createTask(auth, { title: 'Uno', priority: 'HIGH' });
    await createTask(auth, { title: 'Dos', priority: 'HIGH' });
    await createTask(auth, { title: 'Tres', priority: 'LOW' });

    const response = await request(app)
      .get('/api/tasks?priority=HIGH&status=PENDING&page=2&pageSize=1')
      .set('Authorization', auth)
      .expect(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].title).toBe('Uno');
    expect(response.body.pagination).toEqual({ page: 2, pageSize: 1, total: 2, totalPages: 2 });
  });

  it('oculta las tareas de un usuario a los demás', async () => {
    const ana = await signUp();
    const luis = await signUp('luis@example.com');
    const { id } = await createTask(ana.auth);
    const as = (test: request.Test) => test.set('Authorization', luis.auth);

    await as(request(app).get(`/api/tasks/${id}`)).expect(404);
    await as(request(app).patch(`/api/tasks/${id}`)).send({ title: 'x' }).expect(404);
    await as(request(app).patch(`/api/tasks/${id}/status`)).send({ status: 'COMPLETED' }).expect(404);
    await as(request(app).delete(`/api/tasks/${id}`)).expect(404);
    const list = await as(request(app).get('/api/tasks')).expect(200);
    expect(list.body.data).toEqual([]);
    expect(await prisma.task.findUniqueOrThrow({ where: { id } })).toMatchObject({ title: 'Informe', status: 'PENDING' });
  });
});

describe('outbox', () => {
  it('guarda cada evento junto a su tarea y lo envía al worker con el token de servicio', async () => {
    const { id: userId, auth } = await signUp();
    const task = await createTask(auth);
    await request(app)
      .patch(`/api/tasks/${task.id}/status`)
      .set('Authorization', auth)
      .send({ status: 'COMPLETED' })
      .expect(200);

    const events = await prisma.outboxEvent.findMany({ orderBy: { createdAt: 'asc' } });
    expect(events).toMatchObject([
      { type: 'TASK_CREATED', taskId: task.id, userId, status: 'PENDING', attempts: 0 },
      { type: 'TASK_COMPLETED', taskId: task.id, userId, status: 'PENDING', attempts: 0 },
    ]);
    await vi.waitFor(() => expect(worker.requests).toHaveLength(2));
    expect(worker.requests[0]).toMatchObject({
      method: 'POST',
      url: '/events',
      authorization: `Bearer ${WORKER_TOKEN}`,
      body: { id: events[0]?.id, type: 'TASK_CREATED', taskId: task.id, userId },
    });
  });

  it('dos cierres simultáneos generan un solo TASK_COMPLETED', async () => {
    const { auth } = await signUp();
    const { id } = await createTask(auth);
    const complete = () =>
      request(app).patch(`/api/tasks/${id}/status`).set('Authorization', auth).send({ status: 'COMPLETED' });
    const statuses = (await Promise.all([complete(), complete(), complete()])).map(({ status }) => status);

    expect(statuses).toContain(200);
    expect(statuses.every((status) => status === 200 || status === 409)).toBe(true);
    expect(await prisma.outboxEvent.count({ where: { type: 'TASK_COMPLETED' } })).toBe(1);
  });

  it('crea la tarea aunque el worker esté caído y recupera el evento después', async () => {
    const { auth } = await signUp();
    const offline = buildContainer({ WORKER_URL: 'http://127.0.0.1:9' });
    await request(offline.app).post('/api/tasks').set('Authorization', auth).send({ title: 'Sin worker' }).expect(201);
    expect(await prisma.outboxEvent.count({ where: { status: 'PENDING' } })).toBe(1);

    const online = buildContainer();
    online.outboxSweeper.start();
    await vi.waitFor(() => expect(worker.requests).toMatchObject([{ method: 'POST', url: '/process' }]));
    online.outboxSweeper.stop();
  });
});

describe('reportes', () => {
  it('pide el reporte del usuario autenticado y lo devuelve', async () => {
    const { id, auth } = await signUp();
    worker.reply.body = REPORT;
    const response = await request(app).get('/api/reports?days=7').set('Authorization', auth).expect(200);
    expect(response.body.data).toEqual(REPORT);
    expect(worker.requests[0]?.url).toBe(`/reports?userId=${id}&days=7`);
  });

  it.each([
    ['falla', 500, {}],
    ['responde con un formato inesperado', 200, { total: 1 }],
  ])('responde 503 si el worker %s', async (_case, status, body) => {
    const { auth } = await signUp();
    Object.assign(worker.reply, { status, body });
    const response = await request(app).get('/api/reports').set('Authorization', auth).expect(503);
    expect(response.body.error.code).toBe('REPORT_UNAVAILABLE');
  });
});

describe('errores y cabeceras', () => {
  it('distingue validación, JSON inválido, cuerpo excesivo y ruta inexistente', async () => {
    const { auth } = await signUp();
    const post = () => request(app).post('/api/tasks').set('Authorization', auth).type('json');

    const invalid = await post().send({ title: '' }).expect(400);
    expect(invalid.body.error).toMatchObject({ code: 'VALIDATION_ERROR', details: [{ field: 'title' }] });
    expect((await post().send('{mal').expect(400)).body.error.code).toBe('INVALID_JSON');
    expect((await post().send({ title: 'a'.repeat(40_000) }).expect(413)).body.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect((await post().set('Content-Encoding', 'raro').send('{}').expect(415)).body.error.code).toBe('BAD_REQUEST');
    await request(app).get('/api/tasks/no-es-uuid').set('Authorization', auth).expect(400);
    await request(app).get('/api/nada').expect(404);
  });

  it('no filtra detalles internos cuando la base de datos falla', async () => {
    const broken = buildContainer({ DATABASE_URL: 'postgresql://usuario:clave@127.0.0.1:9/nada' });
    const response = await request(broken.app)
      .post('/api/auth/login')
      .send({ email: 'ana@example.com', password: 'secreta-123' })
      .expect(500);
    expect(response.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Ocurrió un error inesperado' } });
    await request(broken.app).get('/api/health').expect(503);
  });

  it('solo autoriza por CORS los orígenes configurados', async () => {
    const allowed = await request(app).get('/api/health').set('Origin', ORIGIN).expect(200);
    const denied = await request(app).get('/api/health').set('Origin', 'https://otro.example').expect(200);
    expect(allowed.headers['access-control-allow-origin']).toBe(ORIGIN);
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });
});
