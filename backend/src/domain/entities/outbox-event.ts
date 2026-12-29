export type OutboxEventType = 'TASK_CREATED' | 'TASK_COMPLETED';

export interface OutboxEvent {
  readonly id: string;
  readonly type: OutboxEventType;
  readonly taskId: string;
  readonly userId: string;
  readonly payload: Readonly<Record<string, string>>;
  readonly createdAt: Date;
}
