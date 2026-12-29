import 'dotenv/config';
import { createContainer } from './container.js';
import { loadEnv } from './infrastructure/config/env.js';
import { createLogger } from './infrastructure/logging/logger.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL);
const container = createContainer(env, logger);

const server = container.app.listen(env.PORT, '0.0.0.0', (error) => {
  if (error) throw error;
  logger.info({ port: env.PORT }, 'API disponible');
  container.outboxSweeper.start();
});

function shutdown(signal: string): void {
  logger.info({ signal }, 'cerrando la API');
  container.outboxSweeper.stop();
  setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
  server.close(async () => {
    await container.close();
    process.exit(0);
  });
}

process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));
