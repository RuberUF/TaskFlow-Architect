import { useState } from 'react';
import { messageOf } from '../../api/client';
import type { Task } from '../../api/types';
import { Alert } from '../../components/Alert';
import { Dialog } from '../../components/Dialog';

interface DeleteTaskDialogProps {
  task: Task;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}

export function DeleteTaskDialog({ task, onConfirm, onClose }: DeleteTaskDialogProps) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setDeleting(true);
    setError(null);
    try {
      await onConfirm();
    } catch (reason) {
      setError(messageOf(reason));
      setDeleting(false);
    }
  }

  return (
    <Dialog title="Eliminar tarea" onClose={onClose}>
      {error && <Alert message={error} />}
      <p className="wrap">
        Se eliminará «{task.title}». Esta acción no se puede deshacer.
      </p>
      <div className="actions">
        <button type="button" className="button" onClick={onClose} autoFocus>
          Cancelar
        </button>
        <button type="button" className="button button-danger" onClick={confirm} disabled={deleting}>
          {deleting ? 'Eliminando…' : 'Eliminar'}
        </button>
      </div>
    </Dialog>
  );
}
