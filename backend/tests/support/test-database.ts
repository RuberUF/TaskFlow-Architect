import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import type { TestProject } from 'vitest/node';
import { createPrismaClient } from '../../src/infrastructure/database/prisma-client.js';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

/** Crea una base de datos exclusiva para la ejecución, aplica las migraciones y la elimina al terminar. */
export default async function setup(project: TestProject) {
  const serverUrl = process.env.TEST_DATABASE_URL;
  if (!serverUrl) {
    throw new Error('Define TEST_DATABASE_URL o ejecuta scripts/test.sh, que crea un PostgreSQL temporal');
  }

  const name = `taskflow_api_test_${randomBytes(6).toString('hex')}`;
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;

  const admin = createPrismaClient(serverUrl);
  await admin.$executeRawUnsafe(`CREATE DATABASE ${name}`);
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url.href },
    stdio: 'pipe',
  });
  project.provide('databaseUrl', url.href);

  return async () => {
    await admin.$executeRawUnsafe(`DROP DATABASE ${name} WITH (FORCE)`);
    await admin.$disconnect();
  };
}
