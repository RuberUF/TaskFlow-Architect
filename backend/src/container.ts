import type { Express } from 'express';
import { createApp } from './app.js';
import { GetCurrentUser } from './application/use-cases/auth/get-current-user.js';
import { LoginUser } from './application/use-cases/auth/login-user.js';
import { RegisterUser } from './application/use-cases/auth/register-user.js';
import { RecoverPendingEvents } from './application/use-cases/outbox/recover-pending-events.js';
import { GetTaskReport } from './application/use-cases/reports/get-task-report.js';
import { ChangeTaskStatus } from './application/use-cases/tasks/change-task-status.js';
import { CreateTask } from './application/use-cases/tasks/create-task.js';
import { DeleteTask } from './application/use-cases/tasks/delete-task.js';
import { GetTask } from './application/use-cases/tasks/get-task.js';
import { ListTasks } from './application/use-cases/tasks/list-tasks.js';
import { UpdateTask } from './application/use-cases/tasks/update-task.js';
import type { Env } from './infrastructure/config/env.js';
import { createPrismaClient } from './infrastructure/database/prisma-client.js';
import { PrismaUnitOfWork } from './infrastructure/database/prisma-unit-of-work.js';
import { OutboxSweeper } from './infrastructure/http/outbox-sweeper.js';
import { WorkerClient } from './infrastructure/http/worker-client.js';
import type { Logger } from './infrastructure/logging/logger.js';
import { PrismaOutboxRepository } from './infrastructure/repositories/prisma-outbox-repository.js';
import { PrismaTaskRepository } from './infrastructure/repositories/prisma-task-repository.js';
import { PrismaUserRepository } from './infrastructure/repositories/prisma-user-repository.js';
import { BcryptPasswordHasher } from './infrastructure/security/bcrypt-password-hasher.js';
import { JwtTokenService } from './infrastructure/security/jwt-token-service.js';
import { AuthController } from './presentation/controllers/auth-controller.js';
import { ReportController } from './presentation/controllers/report-controller.js';
import { TaskController, type TaskUseCases } from './presentation/controllers/task-controller.js';
import { authRateLimit } from './presentation/middlewares/auth-rate-limit.js';
import { authenticate } from './presentation/middlewares/authenticate.js';

export interface Container {
  app: Express;
  outboxSweeper: OutboxSweeper;
  registerUser: RegisterUser;
  taskUseCases: TaskUseCases;
  close(): Promise<void>;
}

/** Raíz de composición: único punto donde se eligen las implementaciones concretas. */
export function createContainer(env: Env, logger: Logger): Container {
  const prisma = createPrismaClient(env.DATABASE_URL);
  const users = new PrismaUserRepository(prisma);
  const tasks = new PrismaTaskRepository(prisma);
  const outbox = new PrismaOutboxRepository(prisma);
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const passwordHasher = new BcryptPasswordHasher(env.BCRYPT_ROUNDS);
  const tokens = new JwtTokenService(env.JWT_SECRET, env.JWT_EXPIRES_IN);
  const worker = new WorkerClient(
    { baseUrl: env.WORKER_URL, token: env.WORKER_TOKEN, timeoutMs: env.WORKER_TIMEOUT_MS },
    logger,
  );

  const registerUser = new RegisterUser(users, passwordHasher, tokens);
  const taskUseCases: TaskUseCases = {
    createTask: new CreateTask(unitOfWork, worker),
    listTasks: new ListTasks(tasks),
    getTask: new GetTask(tasks),
    updateTask: new UpdateTask(tasks),
    changeTaskStatus: new ChangeTaskStatus(tasks, unitOfWork, worker),
    deleteTask: new DeleteTask(tasks),
  };

  const isDatabaseReady = async () => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return true;
    } catch (error) {
      logger.error({ err: error }, 'la base de datos no responde');
      return false;
    }
  };

  const app = createApp(
    {
      authController: new AuthController(
        registerUser,
        new LoginUser(users, passwordHasher, tokens),
        new GetCurrentUser(users),
      ),
      taskController: new TaskController(taskUseCases),
      reportController: new ReportController(new GetTaskReport(worker)),
      requireAuth: authenticate(tokens),
      limitAuthAttempts: authRateLimit(env.AUTH_RATE_LIMIT),
      isDatabaseReady,
    },
    { corsOrigins: env.CORS_ORIGINS, trustProxyHops: env.TRUST_PROXY_HOPS, logger },
  );

  return {
    app,
    outboxSweeper: new OutboxSweeper(
      new RecoverPendingEvents(outbox, worker),
      env.OUTBOX_SWEEP_INTERVAL_MS,
      logger,
    ),
    registerUser,
    taskUseCases,
    close: () => prisma.$disconnect(),
  };
}
