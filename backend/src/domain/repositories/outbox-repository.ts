import type { OutboxEvent } from '../entities/outbox-event.js';

export interface OutboxWriter {
  add(event: OutboxEvent): Promise<void>;
}

export interface OutboxReader {
  hasDueEvents(): Promise<boolean>;
}
