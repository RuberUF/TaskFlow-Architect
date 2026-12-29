import { describe, expect, it, vi } from 'vitest';
import { RecoverPendingEvents } from '../../src/application/use-cases/outbox/recover-pending-events.js';

describe('RecoverPendingEvents', () => {
  it('no llama al worker si no hay eventos vencidos', async () => {
    const processPending = vi.fn();
    const recovery = new RecoverPendingEvents({ hasDueEvents: async () => false }, { processPending });
    expect(await recovery.execute()).toBe(false);
    expect(processPending).not.toHaveBeenCalled();
  });

  it('solicita el procesamiento si hay eventos vencidos', async () => {
    const processPending = vi.fn(async () => undefined);
    const recovery = new RecoverPendingEvents({ hasDueEvents: async () => true }, { processPending });
    expect(await recovery.execute()).toBe(true);
    expect(processPending).toHaveBeenCalledOnce();
  });
});
