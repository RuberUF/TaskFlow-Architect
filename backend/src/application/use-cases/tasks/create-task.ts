import { type NewTask, Task } from '../../../domain/entities/task.js';
import { TaskEventFactory } from '../../../domain/factories/task-event-factory.js';
import type { EventNotifier } from '../../interfaces/event-delivery.js';
import type { UnitOfWork } from '../../interfaces/unit-of-work.js';

export class CreateTask {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly eventNotifier: EventNotifier,
  ) {}

  async execute(input: NewTask): Promise<Task> {
    const task = Task.create(input);
    const event = TaskEventFactory.created(task);
    await this.unitOfWork.run(async ({ tasks, outbox }) => {
      await tasks.create(task);
      await outbox.add(event);
    });
    this.eventNotifier.notify(event);
    return task;
  }
}
