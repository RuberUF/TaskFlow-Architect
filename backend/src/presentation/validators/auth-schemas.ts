import { z } from 'zod';
import { requiredText } from './text.js';

/** bcrypt ignora lo que supere 72 bytes; se rechaza en lugar de truncarlo en silencio. */
const BCRYPT_MAX_BYTES = 72;

const password = z
  .string('La contraseña es obligatoria')
  .refine((value) => Buffer.byteLength(value) <= BCRYPT_MAX_BYTES, 'La contraseña no puede superar 72 bytes');

const email = z
  .string('El correo es obligatorio')
  .trim()
  .max(254, 'El correo es demasiado largo')
  .pipe(z.email('El correo no es válido'));

export const registerSchema = z.strictObject({
  name: requiredText('El nombre', 100),
  email,
  password: password.min(8, 'La contraseña debe tener al menos 8 caracteres'),
});

export const loginSchema = z.strictObject({
  email,
  password: password.min(1, 'La contraseña es obligatoria'),
});
