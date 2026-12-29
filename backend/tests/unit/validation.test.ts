import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../src/infrastructure/config/env.js';
import { registerSchema } from '../../src/presentation/validators/auth-schemas.js';
import { parse } from '../../src/presentation/validators/parse.js';
import { createTaskSchema, listTasksSchema, updateTaskSchema } from '../../src/presentation/validators/task-schemas.js';
import { ValidationError } from '../../src/shared/errors/app-error.js';

const VALID_ENV = {
  DATABASE_URL: 'postgresql://localhost/test',
  JWT_SECRET: 'x'.repeat(32),
  WORKER_TOKEN: 'y'.repeat(32),
  WORKER_URL: 'https://worker.example.com/',
  CORS_ORIGINS: 'https://app.example.com/, http://localhost:5173',
};

describe('validadores', () => {
  it.each([
    ['título vacío', createTaskSchema, { title: '   ' }],
    ['título demasiado largo', createTaskSchema, { title: 'a'.repeat(151) }],
    ['prioridad desconocida', createTaskSchema, { title: 'a', priority: 'URGENT' }],
    ['campo no permitido', createTaskSchema, { title: 'a', userId: 'otro' }],
    ['carácter nulo', createTaskSchema, { title: 'a\u0000b' }],
    ['edición sin cambios', updateTaskSchema, {}],
    ['página inválida', listTasksSchema, { page: '0' }],
    ['contraseña corta', registerSchema, { name: 'Ana', email: 'ana@example.com', password: 'corta' }],
    ['contraseña de más de 72 bytes', registerSchema, { name: 'Ana', email: 'ana@example.com', password: 'ñ'.repeat(37) }],
  ])('rechaza %s', (_case, schema, input) => {
    expect(() => parse<unknown>(schema, input)).toThrow(ValidationError);
  });

  it('indica qué campo falló', () => {
    try {
      parse(createTaskSchema, { title: '' });
      expect.unreachable();
    } catch (error) {
      expect((error as ValidationError).details).toEqual([{ field: 'title', message: 'El título es obligatorio' }]);
    }
  });
});

describe('loadEnv', () => {
  it('normaliza orígenes y URL del worker', () => {
    expect(loadEnv(VALID_ENV)).toMatchObject({
      PORT: 3000,
      WORKER_URL: 'https://worker.example.com',
      CORS_ORIGINS: ['https://app.example.com', 'http://localhost:5173'],
    });
  });

  it('se niega a arrancar con un secreto corto sin mostrar su valor', () => {
    const attempt = () => loadEnv({ ...VALID_ENV, JWT_SECRET: 'debil' });
    expect(attempt).toThrow(/JWT_SECRET/);
    expect(attempt).not.toThrow(/debil/);
  });
});
