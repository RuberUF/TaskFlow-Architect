import type { Task, TaskChanges } from '../../../domain/entities/task.js';
import type { TaskRepository } from '../../../domain/repositories/task-repository.js';
import { NotFoundError } from '../../../shared/errors/app-error.js';

export class UpdateTask {
  constructor(private readonly tasks: TaskRepository) {}

  async execute(id: string, userId: string, changes: TaskChanges): Promise<Task> {
    const task = await this.tasks.findByIdForUser(id, userId);
    const saved = task && (await this.tasks.saveDetails(task.edit(changes)));
    if (!saved) throw new NotFoundError('La tarea no existe');
    return saved;
  }
}
