import { randomUUID } from 'node:crypto';
import type { OutboxEvent } from '../entities/outbox-event.js';
import type { Task } from '../entities/task.js';

/** Único lugar que conoce el contrato de los eventos que consume el worker. */
export const TaskEventFactory = {
  created(task: Task): OutboxEvent {
    const { id, userId, priority, createdAt } = task.toProps();
    return {
      id: randomUUID(),
      type: 'TASK_CREATED',
      taskId: id,
      userId,
      payload: { priority, createdAt: createdAt.toISOString() },
      createdAt,
    };
  },

  completed(task: Task): OutboxEvent {
    const { id, userId, createdAt, completedAt } = task.toProps();
    if (!completedAt) {
      throw new Error('Solo una tarea completada puede generar TASK_COMPLETED');
    }
    return {
      id: randomUUID(),
      type: 'TASK_COMPLETED',
      taskId: id,
      userId,
      payload: { createdAt: createdAt.toISOString(), completedAt: completedAt.toISOString() },
      createdAt: completedAt,
    };
  },
};
