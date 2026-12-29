export interface TaskReport {
  generatedAt: string;
  periodDays: number;
  summary: {
    totalTasks: number;
    pendingTasks: number;
    inProgressTasks: number;
    completedTasks: number;
    completionPercentage: number;
    averageResolutionSeconds: number | null;
  };
  createdByDay: { date: string; count: number }[];
  events: { pending: number; processed: number; failed: number };
}

export interface ReportProvider {
  /** Lanza ReportUnavailableError si el informe no puede generarse. */
  getReport(userId: string, periodDays: number): Promise<TaskReport>;
}
