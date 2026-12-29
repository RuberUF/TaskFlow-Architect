import type { OutboxEvent } from '../../domain/entities/outbox-event.js';
import type { OutboxReader, OutboxWriter } from '../../domain/repositories/outbox-repository.js';
import type { PrismaExecutor } from '../database/prisma-client.js';

export class PrismaOutboxRepository implements OutboxWriter, OutboxReader {
  constructor(private readonly prisma: PrismaExecutor) {}

  async add(event: OutboxEvent): Promise<void> {
    await this.prisma.outboxEvent.create({ data: { ...event, payload: { ...event.payload } } });
  }

  async hasDueEvents(): Promise<boolean> {
    const event = await this.prisma.outboxEvent.findFirst({
      where: { status: 'PENDING', availableAt: { lte: new Date() } },
      select: { id: true },
    });
    return event !== null;
  }
}
