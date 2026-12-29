import type { RecoverPendingEvents } from '../../application/use-cases/outbox/recover-pending-events.js';
import type { Logger } from '../logging/logger.js';

/** Reintenta periódicamente los eventos que no se procesaron tras el primer aviso. */
export class OutboxSweeper {
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(
    private readonly recoverPendingEvents: RecoverPendingEvents,
    private readonly intervalMs: number,
    private readonly logger: Logger,
  ) {}

  start(): void {
    void this.sweep();
    this.timer = setInterval(() => void this.sweep(), this.intervalMs);
  }

  stop(): void {
    clearInterval(this.timer);
  }

  private async sweep(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const requested = await this.recoverPendingEvents.execute();
      if (requested) this.logger.info('procesamiento de eventos pendientes solicitado');
    } catch (error) {
      this.logger.warn(
        { reason: error instanceof Error ? error.message : String(error) },
        'no se pudieron recuperar los eventos; se reintentará',
      );
    } finally {
      this.running = false;
    }
  }
}
