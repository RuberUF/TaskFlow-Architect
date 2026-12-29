import { z } from 'zod';

export const reportQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(90).default(30),
});
