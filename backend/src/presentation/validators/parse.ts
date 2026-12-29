import { type ZodType, z } from 'zod';
import { ValidationError } from '../../shared/errors/app-error.js';

z.config(z.locales.es());

export function parse<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new ValidationError(
    'Los datos enviados no son válidos',
    result.error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message })),
  );
}
