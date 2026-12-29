import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from './infrastructure/logging/logger.js';
import { errorHandler, routeNotFound } from './presentation/middlewares/error-handler.js';
import { requestLogger } from './presentation/middlewares/request-logger.js';
import { type ApiDependencies, apiRoutes } from './presentation/routes/api-routes.js';

export interface AppOptions {
  corsOrigins: string[];
  trustProxyHops: number;
  logger: Logger;
}

export function createApp(dependencies: ApiDependencies, options: AppOptions): Express {
  const app = express();
  app.set('trust proxy', options.trustProxyHops);
  app.use(requestLogger(options.logger));
  app.use(helmet());
  app.use(cors({ origin: options.corsOrigins, methods: ['GET', 'POST', 'PATCH', 'DELETE'], maxAge: 600 }));
  app.use(express.json({ limit: '32kb' }));
  app.use('/api', apiRoutes(dependencies));
  app.use(routeNotFound);
  app.use(errorHandler(options.logger));
  return app;
}
