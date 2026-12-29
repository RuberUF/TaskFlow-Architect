import type { OutboxReader } from '../../../domain/repositories/outbox-repository.js';
import type { BacklogProcessor } from '../../interfaces/event-delivery.js';

export class RecoverPendingEvents {
  constructor(
    private readonly outbox: OutboxReader,
    private readonly backlog: BacklogProcessor,
  ) {}

  /** Solo llama al worker si hay trabajo, para no mantenerlo despierto sin motivo. */
  async execute(): Promise<boolean> {
    if (!(await this.outbox.hasDueEvents())) return false;
    await this.backlog.processPending();
    return true;
  }
}
