import { useCallback, useMemo, useState } from 'react';
import { ApiClient } from '../api/client';
import type { Session } from '../api/types';
import { ReportPanel } from './reports/ReportPanel';
import { TasksPanel } from './tasks/TasksPanel';

interface DashboardProps {
  session: Session;
  onEndSession: (notice?: string) => void;
}

export function Dashboard({ session, onEndSession }: DashboardProps) {
  const [reportVersion, setReportVersion] = useState(0);
  const refreshReport = useCallback(() => setReportVersion((current) => current + 1), []);
  const api = useMemo(
    () => new ApiClient(session.token, () => onEndSession('Tu sesión ha expirado. Vuelve a entrar.')),
    [session.token, onEndSession],
  );

  return (
    <>
      <header className="topbar">
        <span className="brand">TaskFlow</span>
        <span className="topbar-user">{session.user.name}</span>
        <button type="button" className="button button-small" onClick={() => onEndSession()}>
          Cerrar sesión
        </button>
      </header>
      <main className="dashboard">
        <TasksPanel api={api} onTasksChanged={refreshReport} />
        <ReportPanel api={api} version={reportVersion} onRefresh={refreshReport} />
      </main>
    </>
  );
}
