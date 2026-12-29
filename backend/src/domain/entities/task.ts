import { randomUUID } from 'node:crypto';

export const TASK_STATUSES = ['PENDING', 'IN_PROGRESS', 'COMPLETED'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export interface TaskProps {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly status: TaskStatus;
  readonly priority: TaskPriority;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly completedAt: Date | null;
  readonly userId: string;
}

export interface NewTask {
  userId: string;
  title: string;
  description?: string;
  priority?: TaskPriority;
}

export type TaskChanges = Partial<Pick<TaskProps, 'title' | 'description' | 'priority'>>;

export class Task {
  private constructor(private readonly props: TaskProps) {}

  static create(input: NewTask, now = new Date()): Task {
    return new Task({
      id: randomUUID(),
      title: input.title,
      description: input.description ?? '',
      status: 'PENDING',
      priority: input.priority ?? 'MEDIUM',
      createdAt: now,
      updatedAt: now,
      completedAt: null,
      userId: input.userId,
    });
  }

  static restore(props: TaskProps): Task {
    return new Task(props);
  }

  get id() {
    return this.props.id;
  }

  get userId() {
    return this.props.userId;
  }

  get status() {
    return this.props.status;
  }

  edit(changes: TaskChanges, now = new Date()): Task {
    return new Task({ ...this.props, ...changes, updatedAt: now });
  }

  changeStatus(status: TaskStatus, now = new Date()): Task {
    if (status === this.props.status) return this;
    return new Task({
      ...this.props,
      status,
      updatedAt: now,
      completedAt: status === 'COMPLETED' ? now : null,
    });
  }

  toProps(): TaskProps {
    return { ...this.props };
  }
}
