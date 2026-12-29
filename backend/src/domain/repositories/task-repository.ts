import type { Task, TaskPriority, TaskStatus } from '../entities/task.js';

export interface TaskFilters {
  status?: TaskStatus;
  priority?: TaskPriority;
}

export interface Page {
  page: number;
  pageSize: number;
}

/** Toda lectura o escritura exige userId: no existe una vía para tocar tareas ajenas. */
export interface TaskRepository {
  create(task: Task): Promise<void>;
  findByIdForUser(id: string, userId: string): Promise<Task | null>;
  listForUser(userId: string, filters: TaskFilters, page: Page): Promise<{ tasks: Task[]; total: number }>;
  /** Persiste título, descripción y prioridad. Devuelve null si la tarea ya no existe. */
  saveDetails(task: Task): Promise<Task | null>;
  /** Solo escribe si el estado almacenado sigue siendo expectedStatus. */
  saveStatus(task: Task, expectedStatus: TaskStatus): Promise<boolean>;
  deleteForUser(id: string, userId: string): Promise<boolean>;
}
