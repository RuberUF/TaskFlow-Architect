import type { Task, TaskStatus } from '../../api/types';
import { entriesOf, PRIORITY_LABELS, STATUS_LABELS } from './labels';

const dateFormat = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' });

interface TaskItemProps {
  task: Task;
  busy: boolean;
  onChangeStatus: (status: TaskStatus) => void;
  onEdit: () => void;
  onDelete: () => void;
}

export function TaskItem({ task, busy, onChangeStatus, onEdit, onDelete }: TaskItemProps) {
  return (
    <li className={`task task-${task.status.toLowerCase()}`}>
      <div className="task-body">
        <h3 className="wrap">{task.title}</h3>
        {task.description && <p className="task-description wrap">{task.description}</p>}
        <p className="task-meta">
          <span className={`priority priority-${task.priority.toLowerCase()}`}>
            Prioridad {PRIORITY_LABELS[task.priority].toLowerCase()}
          </span>
          <span>Creada el {dateFormat.format(new Date(task.createdAt))}</span>
          {task.completedAt && <span>Completada el {dateFormat.format(new Date(task.completedAt))}</span>}
        </p>
      </div>
      <div className="task-actions">
        <select
          className={`status status-${task.status.toLowerCase()}`}
          aria-label={`Estado de ${task.title}`}
          value={task.status}
          disabled={busy}
          onChange={(event) => onChangeStatus(event.target.value as TaskStatus)}
        >
          {entriesOf(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <button type="button" className="button button-small" onClick={onEdit} aria-label={`Editar ${task.title}`}>
          Editar
        </button>
        <button type="button" className="button button-small" onClick={onDelete} aria-label={`Eliminar ${task.title}`}>
          Eliminar
        </button>
      </div>
    </li>
  );
}
