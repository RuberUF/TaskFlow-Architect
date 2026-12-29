import type { Request, Response } from 'express';
import type { GetTaskReport } from '../../application/use-cases/reports/get-task-report.js';
import { authenticatedUserId } from '../middlewares/authenticate.js';
import { parse } from '../validators/parse.js';
import { reportQuerySchema } from '../validators/report-schemas.js';

export class ReportController {
  constructor(private readonly getTaskReport: GetTaskReport) {}

  get = async (request: Request, response: Response) => {
    const { days } = parse(reportQuerySchema, request.query);
    const report = await this.getTaskReport.execute(authenticatedUserId(response), days);
    response.json({ data: report });
  };
}
