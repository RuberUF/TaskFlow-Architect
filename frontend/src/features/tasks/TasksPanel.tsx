import { useCallback, useEffect, useState } from 'react';
import { type ApiClient, messageOf } from '../../api/client';
import type { Task, TaskFilters, TaskInput, TaskPage, TaskPriority, TaskStatus } from '../../api/types';
import { Alert } from '../../components/Alert';
import { ColdStartHint } from '../../components/ColdStartHint';
import { DeleteTaskDialog } from './DeleteTaskDialog';
import { entriesOf, PRIORITY_LABELS, STATUS_LABELS } from './labels';
import { TaskFormDialog } from './TaskFormDialog';
import { TaskItem } from './TaskItem';

const NO_FILTERS: TaskFilters = { status: '', priority: '' };

type OpenDialog = { kind: 'create' } | { kind: 'edit' | 'delete'; task: Task } | null;

interface TasksPanelProps {
  api: ApiClient;
  onTasksChanged: () => void;
}

export function TasksPanel({ api, onTasksChanged }: TasksPanelProps) {
  const [filters, setFilters] = useState(NO_FILTERS);
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<TaskPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<OpenDialog>(null);

  const reload = useCallback(() => setVersion((current) => current + 1), []);
  const closeDialog = useCallback(() => setDialog(null), []);

  useEffect(() => {
    let ignore = false;
    api.listTasks(filters, page).then(
      (loaded) => {
        if (ignore) return;
        setError(null);
        const lastPage = Math.max(1, loaded.pagination.totalPages);
        if (page > lastPage) setPage(lastPage);
        else setResult(loaded);
      },
      (reason: unknown) => {
        if (!ignore) setError(messageOf(reason));
      },
    );
    return () => {
      ignore = true;
    };
  }, [api, filters, page, version]);

  function changeFilters(changes: Partial<TaskFilters>) {
    setFilters((current) => ({ ...current, ...changes }));
    setPage(1);
  }

  function taskChanged() {
    setDialog(null);
    reload();
    onTasksChanged();
  }

  async function createTask(input: TaskInput) {
    await api.createTask(input);
    setFilters(NO_FILTERS);
    setPage(1);
    taskChanged();
  }

  async function changeStatus(task: Task, status: TaskStatus) {
    setBusyTaskId(task.id);
    setError(null);
    try {
      await api.changeStatus(task.id, status);
      taskChanged();
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusyTaskId(null);
    }
  }

  const hasFilters = filters.status !== '' || filters.priority !== '';

  return (
    <section aria-labelledby="tasks-title">
      <div className="section-header">
        <h1 id="tasks-title">Tareas</h1>
        <button type="button" className="button button-primary" onClick={() => setDialog({ kind: 'create' })}>
          Nueva tarea
        </button>
      </div>

      <div className="filters">
        <label>
          Estado
          <select
            value={filters.status}
            onChange={(event) => changeFilters({ status: event.target.value as TaskStatus | '' })}
          >
            <option value="">Todos</option>
            {entriesOf(STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Prioridad
          <select
            value={filters.priority}
            onChange={(event) => changeFilters({ priority: event.target.value as TaskPriority | '' })}
          >
            <option value="">Todas</option>
            {entriesOf(PRIORITY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && <Alert message={error} onRetry={reload} />}

      {!result && !error && (
        <div className="empty" role="status">
          <p>Cargando tareas…</p>
          <ColdStartHint />
        </div>
      )}

      {result?.data.length === 0 && (
        <div className="empty">
          {hasFilters ? (
            <>
              <p>Ninguna tarea coincide con estos filtros.</p>
              <button type="button" className="button" onClick={() => changeFilters(NO_FILTERS)}>
                Quitar filtros
              </button>
            </>
          ) : (
            <>
              <p>Todavía no tienes tareas.</p>
              <button type="button" className="button" onClick={() => setDialog({ kind: 'create' })}>
                Crear la primera
              </button>
            </>
          )}
        </div>
      )}

      {result && result.data.length > 0 && (
        <>
          <ul className="card task-list">
            {result.data.map((task) => (
              <TaskItem
                key={task.id}
                task={task}
                busy={busyTaskId === task.id}
                onChangeStatus={(status) => void changeStatus(task, status)}
                onEdit={() => setDialog({ kind: 'edit', task })}
                onDelete={() => setDialog({ kind: 'delete', task })}
              />
            ))}
          </ul>
          <nav className="pagination" aria-label="Paginación">
            <button type="button" className="button button-small" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Anterior
            </button>
            <span>
              Página {result.pagination.page} de {result.pagination.totalPages} · {result.pagination.total}{' '}
              {result.pagination.total === 1 ? 'tarea' : 'tareas'}
            </span>
            <button
              type="button"
              className="button button-small"
              disabled={page >= result.pagination.totalPages}
              onClick={() => setPage(page + 1)}
            >
              Siguiente
            </button>
          </nav>
        </>
      )}

      {dialog?.kind === 'create' && <TaskFormDialog onSave={createTask} onClose={closeDialog} />}
      {dialog?.kind === 'edit' && (
        <TaskFormDialog
          task={dialog.task}
          onSave={async (input) => {
            await api.updateTask(dialog.task.id, input);
            taskChanged();
          }}
          onClose={closeDialog}
        />
      )}
      {dialog?.kind === 'delete' && (
        <DeleteTaskDialog
          task={dialog.task}
          onConfirm={async () => {
            await api.deleteTask(dialog.task.id);
            taskChanged();
          }}
          onClose={closeDialog}
        />
      )}
    </section>
  );
}
