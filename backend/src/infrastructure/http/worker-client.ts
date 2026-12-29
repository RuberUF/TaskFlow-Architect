import { z } from 'zod';
import type { BacklogProcessor, EventNotifier } from '../../application/interfaces/event-delivery.js';
import type { ReportProvider, TaskReport } from '../../application/interfaces/report-provider.js';
import type { OutboxEvent } from '../../domain/entities/outbox-event.js';
import { ReportUnavailableError } from '../../shared/errors/app-error.js';
import type { Logger } from '../logging/logger.js';

const count = z.number().int().nonnegative();

const reportSchema = z.object({
  generatedAt: z.string(),
  periodDays: count,
  summary: z.object({
    totalTasks: count,
    pendingTasks: count,
    inProgressTasks: count,
    completedTasks: count,
    completionPercentage: z.number(),
    averageResolutionSeconds: z.number().nullable(),
  }),
  createdByDay: z.array(z.object({ date: z.string(), count })),
  events: z.object({ pending: count, processed: count, failed: count }),
});

export interface WorkerClientOptions {
  baseUrl: string;
  token: string;
  timeoutMs: number;
}

export class WorkerClient implements EventNotifier, BacklogProcessor, ReportProvider {
  constructor(
    private readonly options: WorkerClientOptions,
    private readonly logger: Logger,
  ) {}

  notify(event: OutboxEvent): void {
    this.request('POST', '/events', event).catch((error: unknown) => {
      this.logger.warn({ eventId: event.id, reason: describe(error) }, 'aviso no entregado; el evento sigue pendiente');
    });
  }

  async processPending(): Promise<void> {
    await this.request('POST', '/process', {});
  }

  async getReport(userId: string, periodDays: number): Promise<TaskReport> {
    try {
      const query = new URLSearchParams({ userId, days: String(periodDays) });
      return reportSchema.parse(await this.request('GET', `/reports?${query}`));
    } catch (error) {
      this.logger.warn({ reason: describe(error) }, 'reporte no disponible');
      throw new ReportUnavailableError('El servicio de reportes no está disponible. Inténtalo en unos segundos');
    }
  }

  private async request(method: string, path: string, body?: unknown): Promise<unknown> {
    const response = await fetch(`${this.options.baseUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.options.token}`,
        ...(body !== undefined && { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(this.options.timeoutMs),
      redirect: 'error',
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`el worker respondió ${response.status} en ${method} ${path.split('?')[0]}`);
    }
    return response.json();
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
