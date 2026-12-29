import type { ReportProvider, TaskReport } from '../../interfaces/report-provider.js';

export class GetTaskReport {
  constructor(private readonly reports: ReportProvider) {}

  execute(userId: string, periodDays: number): Promise<TaskReport> {
    return this.reports.getReport(userId, periodDays);
  }
}
