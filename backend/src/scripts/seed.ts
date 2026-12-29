import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import type { NewTask, TaskStatus } from '../domain/entities/task.js';
import { createContainer } from '../container.js';
import { loadEnv } from '../infrastructure/config/env.js';
import { createLogger } from '../infrastructure/logging/logger.js';
import { ConflictError } from '../shared/errors/app-error.js';

const DEMO_EMAIL = 'demo@taskflow.example';

const DEMO_TASKS: (Omit<NewTask, 'userId'> & { status: TaskStatus })[] = [
  { title: 'Definir el contrato de la API', priority: 'HIGH', status: 'COMPLETED' },
  { title: 'Revisar los índices de tasks', priority: 'MEDIUM', status: 'IN_PROGRESS' },
  { title: 'Escribir la guía de despliegue', priority: 'LOW', status: 'PENDING' },
];

const env = loadEnv();
const container = createContainer(env, createLogger('warn'));
const password = process.env.SEED_PASSWORD ?? randomBytes(9).toString('base64url');

try {
  const { user } = await container.registerUser.execute({ name: 'Usuario demo', email: DEMO_EMAIL, password });
  for (const { status, ...input } of DEMO_TASKS) {
    const task = await container.taskUseCases.createTask.execute({ ...input, userId: user.id });
    await container.taskUseCases.changeTaskStatus.execute(task.id, user.id, status);
  }
  console.log(`Usuario de demostración: ${DEMO_EMAIL} / ${password}`);
} catch (error) {
  if (!(error instanceof ConflictError)) throw error;
  console.log(`Los datos de demostración ya existen (${DEMO_EMAIL}). No se modificó nada.`);
} finally {
  await container.close();
}
