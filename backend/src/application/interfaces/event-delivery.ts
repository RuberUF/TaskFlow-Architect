import type { OutboxEvent } from '../../domain/entities/outbox-event.js';

/**
 * Aviso inmediato al worker, sin garantía de entrega. No bloquea ni lanza:
 * el evento ya está guardado en el outbox y se recuperará más tarde.
 */
export interface EventNotifier {
  notify(event: OutboxEvent): void;
}

export interface BacklogProcessor {
  processPending(): Promise<void>;
}
