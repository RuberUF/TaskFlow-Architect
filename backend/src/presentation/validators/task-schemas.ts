import { z } from 'zod';
import { TASK_PRIORITIES, TASK_STATUSES } from '../../domain/entities/task.js';
import { requiredText, safeText } from './text.js';

const title = requiredText('El título', 150);
const description = safeText('La descripción', 2000);
const priority = z.enum(TASK_PRIORITIES, `La prioridad debe ser ${TASK_PRIORITIES.join(', ')}`);
const status = z.enum(TASK_STATUSES, `El estado debe ser ${TASK_STATUSES.join(', ')}`);

export const taskIdSchema = z.object({ id: z.uuid('El identificador no es válido') });

export const createTaskSchema = z.strictObject({
  title,
  description: description.optional(),
  priority: priority.optional(),
});

export const updateTaskSchema = z
  .strictObject({ title, description, priority })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, 'Indica al menos un campo para actualizar');

export const changeStatusSchema = z.strictObject({ status });

export const listTasksSchema = z.object({
  status: status.optional(),
  priority: priority.optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
