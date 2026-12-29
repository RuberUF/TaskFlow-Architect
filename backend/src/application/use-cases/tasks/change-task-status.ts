import type { Task, TaskStatus } from '../../../domain/entities/task.js';
import { TaskEventFactory } from '../../../domain/factories/task-event-factory.js';
import type { TaskRepository } from '../../../domain/repositories/task-repository.js';
import { ConflictError, NotFoundError } from '../../../shared/errors/app-error.js';
import type { EventNotifier } from '../../interfaces/event-delivery.js';
import type { UnitOfWork } from '../../interfaces/unit-of-work.js';

export class ChangeTaskStatus {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly eventNotifier: EventNotifier,
  ) {}

  async execute(id: string, userId: string, status: TaskStatus): Promise<Task> {
    const current = await this.tasks.findByIdForUser(id, userId);
    if (!current) throw new NotFoundError('La tarea no existe');
    if (current.status === status) return current;

    const updated = current.changeStatus(status);
    const event = status === 'COMPLETED' ? TaskEventFactory.completed(updated) : null;

    await this.unitOfWork.run(async ({ tasks, outbox }) => {
      const saved = await tasks.saveStatus(updated, current.status);
      if (!saved) throw new ConflictError('La tarea cambió mientras se actualizaba. Vuelve a intentarlo');
      if (event) await outbox.add(event);
    });

    if (event) this.eventNotifier.notify(event);
    return updated;
  }
}
