import { Task, type TaskStatus } from '../../domain/entities/task.js';
import type { Page, TaskFilters, TaskRepository } from '../../domain/repositories/task-repository.js';
import type { PrismaExecutor } from '../database/prisma-client.js';

export class PrismaTaskRepository implements TaskRepository {
  constructor(private readonly prisma: PrismaExecutor) {}

  async create(task: Task): Promise<void> {
    await this.prisma.task.create({ data: task.toProps() });
  }

  async findByIdForUser(id: string, userId: string): Promise<Task | null> {
    const row = await this.prisma.task.findFirst({ where: { id, userId } });
    return row && Task.restore(row);
  }

  async listForUser(
    userId: string,
    filters: TaskFilters,
    { page, pageSize }: Page,
  ): Promise<{ tasks: Task[]; total: number }> {
    const where = { userId, ...filters };
    const [rows, total] = await Promise.all([
      this.prisma.task.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.task.count({ where }),
    ]);
    return { tasks: rows.map((row) => Task.restore(row)), total };
  }

  async saveDetails(task: Task): Promise<Task | null> {
    const { id, userId, title, description, priority, updatedAt } = task.toProps();
    const [row] = await this.prisma.task.updateManyAndReturn({
      where: { id, userId },
      data: { title, description, priority, updatedAt },
    });
    return row ? Task.restore(row) : null;
  }

  async saveStatus(task: Task, expectedStatus: TaskStatus): Promise<boolean> {
    const { id, userId, status, updatedAt, completedAt } = task.toProps();
    const { count } = await this.prisma.task.updateMany({
      where: { id, userId, status: expectedStatus },
      data: { status, updatedAt, completedAt },
    });
    return count === 1;
  }

  async deleteForUser(id: string, userId: string): Promise<boolean> {
    const { count } = await this.prisma.task.deleteMany({ where: { id, userId } });
    return count === 1;
  }
}
