import { z } from 'zod';

const integer = (defaultValue: number, min: number, max: number) =>
  z.coerce.number().int().min(min).max(max).default(defaultValue);

const envSchema = z.object({
  PORT: integer(3000, 1, 65535),
  LOG_LEVEL: z.enum(['silent', 'error', 'warn', 'info', 'debug']).default('info'),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'debe ser una URL de PostgreSQL'),
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().regex(/^\d+[smhd]$/, 'usa un formato como 15m, 2h o 7d').default('2h'),
  BCRYPT_ROUNDS: integer(12, 4, 15),
  CORS_ORIGINS: z
    .string()
    .transform((value) => value.split(',').map((origin) => origin.trim().replace(/\/+$/, '')).filter(Boolean))
    .pipe(z.array(z.url()).min(1)),
  WORKER_URL: z.url({ protocol: /^https?$/ }).transform((value) => value.replace(/\/+$/, '')),
  WORKER_TOKEN: z.string().min(32),
  WORKER_TIMEOUT_MS: integer(10_000, 100, 120_000),
  OUTBOX_SWEEP_INTERVAL_MS: integer(60_000, 1_000, 3_600_000),
  TRUST_PROXY_HOPS: integer(0, 0, 10),
  AUTH_RATE_LIMIT: integer(30, 1, 10_000),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Configuración no válida. ${problems.join('; ')}`);
  }
  return result.data;
}
