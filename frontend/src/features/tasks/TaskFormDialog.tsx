import { type FormEvent, useState } from 'react';
import { ApiError, messageOf } from '../../api/client';
import type { Task, TaskInput, TaskPriority } from '../../api/types';
import { Alert } from '../../components/Alert';
import { Dialog } from '../../components/Dialog';
import { entriesOf, PRIORITY_LABELS } from './labels';

interface TaskFormDialogProps {
  task?: Task;
  onSave: (input: TaskInput) => Promise<void>;
  onClose: () => void;
}

export function TaskFormDialog({ task, onSave, onClose }: TaskFormDialogProps) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const fields = error instanceof ApiError ? error.fields : {};

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError(null);
    try {
      await onSave({
        title: String(form.get('title')),
        description: String(form.get('description')),
        priority: form.get('priority') as TaskPriority,
      });
    } catch (reason) {
      setError(reason);
      setSaving(false);
    }
  }

  return (
    <Dialog title={task ? 'Editar tarea' : 'Nueva tarea'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        {error !== null && <Alert message={messageOf(error)} />}
        <label className="field">
          Título
          <input name="title" defaultValue={task?.title} required maxLength={150} pattern=".*\S.*" autoFocus />
          {fields.title && <small className="field-error">{fields.title}</small>}
        </label>
        <label className="field">
          Descripción
          <textarea name="description" defaultValue={task?.description} rows={4} maxLength={2000} />
          {fields.description && <small className="field-error">{fields.description}</small>}
        </label>
        <label className="field">
          Prioridad
          <select name="priority" defaultValue={task?.priority ?? 'MEDIUM'}>
            {entriesOf(PRIORITY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="actions">
          <button type="button" className="button" onClick={onClose}>
            Cancelar
          </button>
          <button className="button button-primary" disabled={saving}>
            {saving ? 'Guardando…' : task ? 'Guardar cambios' : 'Crear tarea'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
