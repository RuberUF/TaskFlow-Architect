import { type RequestHandler, Router } from 'express';
import type { AuthController } from '../controllers/auth-controller.js';
import type { ReportController } from '../controllers/report-controller.js';
import type { TaskController } from '../controllers/task-controller.js';

export interface ApiDependencies {
  authController: AuthController;
  taskController: TaskController;
  reportController: ReportController;
  requireAuth: RequestHandler;
  limitAuthAttempts: RequestHandler;
  isDatabaseReady: () => Promise<boolean>;
}

export function apiRoutes(dependencies: ApiDependencies): Router {
  const { authController, taskController, reportController, requireAuth, limitAuthAttempts } = dependencies;
  const router = Router();

  router.get('/health', async (_request, response) => {
    const ready = await dependencies.isDatabaseReady();
    response
      .status(ready ? 200 : 503)
      .json({ status: ready ? 'ok' : 'unavailable', service: 'api', database: ready ? 'up' : 'down' });
  });

  router.post('/auth/register', limitAuthAttempts, authController.register);
  router.post('/auth/login', limitAuthAttempts, authController.login);
  router.get('/auth/me', requireAuth, authController.me);

  router.post('/tasks', requireAuth, taskController.create);
  router.get('/tasks', requireAuth, taskController.list);
  router.get('/tasks/:id', requireAuth, taskController.get);
  router.patch('/tasks/:id', requireAuth, taskController.update);
  router.patch('/tasks/:id/status', requireAuth, taskController.changeStatus);
  router.delete('/tasks/:id', requireAuth, taskController.delete);

  router.get('/reports', requireAuth, reportController.get);

  return router;
}
