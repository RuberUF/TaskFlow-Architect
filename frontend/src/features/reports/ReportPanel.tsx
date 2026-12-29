import { useState } from 'react';
import type { ApiClient } from '../../api/client';
import type { Report } from '../../api/types';
import { Alert } from '../../components/Alert';
import { CreatedByDayChart } from './CreatedByDayChart';
import { formatDuration } from './format';
import { useReport } from './useReport';

const PERIODS = [7, 30, 90];
const timeFormat = new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

interface ReportPanelProps {
  api: ApiClient;
  version: number;
  onRefresh: () => void;
}

export function ReportPanel({ api, version, onRefresh }: ReportPanelProps) {
  const [days, setDays] = useState(7);
  const { report, error, waking } = useReport(api, days, version);

  return (
    <aside aria-labelledby="report-title">
      <div className="section-header">
        <h2 id="report-title">Reporte</h2>
        <button type="button" className="button button-small" onClick={onRefresh}>
          Actualizar
        </button>
      </div>
      <div className="card report">
        <label className="report-period">
          Período
          <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
            {PERIODS.map((period) => (
              <option key={period} value={period}>
                Últimos {period} días
              </option>
            ))}
          </select>
        </label>
        {error && <Alert message={error} onRetry={onRefresh} />}
        {waking && (
          <p className="notice" role="status">
            El servicio de reportes se está iniciando. Se reintentará automáticamente.
          </p>
        )}
        {!report && !error && !waking && <p role="status">Generando reporte…</p>}
        {report && <ReportDetails report={report} />}
      </div>
    </aside>
  );
}

function ReportDetails({ report }: { report: Report }) {
  const { summary, events } = report;
  return (
    <>
      <div className="completion">
        <p>
          <strong>{summary.completionPercentage.toLocaleString('es')} %</strong> completado
        </p>
        <progress max={100} value={summary.completionPercentage} aria-label="Porcentaje de finalización" />
      </div>
      <dl className="stats">
        <Stat label="Total" value={summary.totalTasks} />
        <Stat label="Pendientes" value={summary.pendingTasks} />
        <Stat label="En progreso" value={summary.inProgressTasks} />
        <Stat label="Completadas" value={summary.completedTasks} />
      </dl>
      <dl className="stats stats-wide">
        <Stat label="Tiempo medio de resolución" value={formatDuration(summary.averageResolutionSeconds)} />
      </dl>
      <CreatedByDayChart days={report.createdByDay} />
      <p className="report-footer">
        Eventos: {events.processed} procesados, {events.pending} pendientes, {events.failed} fallidos.
        <br />
        Generado a las {timeFormat.format(new Date(report.generatedAt))}.
      </p>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
