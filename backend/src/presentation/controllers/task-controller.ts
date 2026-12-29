import type { Request, Response } from 'express';
import type { ChangeTaskStatus } from '../../application/use-cases/tasks/change-task-status.js';
import type { CreateTask } from '../../application/use-cases/tasks/create-task.js';
import type { DeleteTask } from '../../application/use-cases/tasks/delete-task.js';
import type { GetTask } from '../../application/use-cases/tasks/get-task.js';
import type { ListTasks } from '../../application/use-cases/tasks/list-tasks.js';
import type { UpdateTask } from '../../application/use-cases/tasks/update-task.js';
import { authenticatedUserId } from '../middlewares/authenticate.js';
import { parse } from '../validators/parse.js';
import {
  changeStatusSchema,
  createTaskSchema,
  listTasksSchema,
  taskIdSchema,
  updateTaskSchema,
} from '../validators/task-schemas.js';

export interface TaskUseCases {
  createTask: CreateTask;
  listTasks: ListTasks;
  getTask: GetTask;
  updateTask: UpdateTask;
  changeTaskStatus: ChangeTaskStatus;
  deleteTask: DeleteTask;
}

export class TaskController {
  constructor(private readonly useCases: TaskUseCases) {}

  create = async (request: Request, response: Response) => {
    const input = parse(createTaskSchema, request.body);
    const task = await this.useCases.createTask.execute({ ...input, userId: authenticatedUserId(response) });
    response.status(201).location(`/api/tasks/${task.id}`).json({ data: task.toProps() });
  };

  list = async (request: Request, response: Response) => {
    const { page, pageSize, ...filters } = parse(listTasksSchema, request.query);
    const { tasks, total } = await this.useCases.listTasks.execute(authenticatedUserId(response), filters, {
      page,
      pageSize,
    });
    response.json({
      data: tasks.map((task) => task.toProps()),
      pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    });
  };

  get = async (request: Request, response: Response) => {
    const { id } = parse(taskIdSchema, request.params);
    const task = await this.useCases.getTask.execute(id, authenticatedUserId(response));
    response.json({ data: task.toProps() });
  };

  update = async (request: Request, response: Response) => {
    const { id } = parse(taskIdSchema, request.params);
    const changes = parse(updateTaskSchema, request.body);
    const task = await this.useCases.updateTask.execute(id, authenticatedUserId(response), changes);
    response.json({ data: task.toProps() });
  };

  changeStatus = async (request: Request, response: Response) => {
    const { id } = parse(taskIdSchema, request.params);
    const { status } = parse(changeStatusSchema, request.body);
    const task = await this.useCases.changeTaskStatus.execute(id, authenticatedUserId(response), status);
    response.json({ data: task.toProps() });
  };

  delete = async (request: Request, response: Response) => {
    const { id } = parse(taskIdSchema, request.params);
    await this.useCases.deleteTask.execute(id, authenticatedUserId(response));
    response.status(204).end();
  };
}
