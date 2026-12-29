import { z } from 'zod';

const NULL_CHARACTER = '\u0000';

/** PostgreSQL no admite el carácter nulo en columnas de texto. */
export const safeText = (label: string, maxLength: number) =>
  z
    .string(`${label} debe ser texto`)
    .trim()
    .max(maxLength, `${label} no puede superar ${maxLength} caracteres`)
    .refine((value) => !value.includes(NULL_CHARACTER), `${label} contiene caracteres no permitidos`);

export const requiredText = (label: string, maxLength: number) =>
  safeText(label, maxLength).min(1, `${label} es obligatorio`);
