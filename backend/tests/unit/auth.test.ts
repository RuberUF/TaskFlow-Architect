import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GetCurrentUser } from '../../src/application/use-cases/auth/get-current-user.js';
import { LoginUser } from '../../src/application/use-cases/auth/login-user.js';
import { RegisterUser } from '../../src/application/use-cases/auth/register-user.js';
import { ConflictError, UnauthorizedError, ValidationError } from '../../src/shared/errors/app-error.js';
import { fakePasswordHasher, fakeTokenIssuer, InMemoryUserRepository } from '../support/fakes.js';

const ANA = { name: 'Ana', email: 'ana@example.com', password: 'secreta-123' };

let users: InMemoryUserRepository;
let registerUser: RegisterUser;
let loginUser: LoginUser;

beforeEach(() => {
  users = new InMemoryUserRepository();
  registerUser = new RegisterUser(users, fakePasswordHasher, fakeTokenIssuer);
  loginUser = new LoginUser(users, fakePasswordHasher, fakeTokenIssuer);
});

describe('RegisterUser', () => {
  it('guarda el hash, normaliza el correo y no devuelve credenciales', async () => {
    const result = await registerUser.execute({ ...ANA, email: '  ANA@Example.com ' });

    expect(users.users[0]).toMatchObject({ email: 'ana@example.com', passwordHash: 'hashed:secreta-123' });
    expect(result.token).toBe(`token:${result.user.id}`);
    expect(result.user).not.toHaveProperty('passwordHash');
  });

  it('rechaza un correo ya registrado', async () => {
    await registerUser.execute(ANA);
    await expect(registerUser.execute({ ...ANA, email: 'ANA@example.com' })).rejects.toThrow(ConflictError);
    expect(users.users).toHaveLength(1);
  });

  it('rechaza un correo mal formado', async () => {
    await expect(registerUser.execute({ ...ANA, email: 'ana' })).rejects.toThrow(ValidationError);
  });
});

describe('LoginUser', () => {
  it('emite un token con credenciales correctas', async () => {
    const { user } = await registerUser.execute(ANA);
    const result = await loginUser.execute({ email: ANA.email, password: ANA.password });
    expect(result).toEqual({ token: `token:${user.id}`, user });
  });

  it('responde igual ante contraseña incorrecta y correo inexistente', async () => {
    await registerUser.execute(ANA);
    const wrongPassword = await loginUser.execute({ email: ANA.email, password: 'otra' }).catch((e) => e);
    const unknownEmail = await loginUser.execute({ email: 'x@example.com', password: 'otra' }).catch((e) => e);

    expect(wrongPassword).toBeInstanceOf(UnauthorizedError);
    expect(unknownEmail).toBeInstanceOf(UnauthorizedError);
    expect(unknownEmail.message).toBe(wrongPassword.message);
  });

  it('compara un hash aunque el correo no exista', async () => {
    const verify = vi.spyOn(fakePasswordHasher, 'verify');
    await loginUser.execute({ email: 'x@example.com', password: 'otra' }).catch(() => undefined);
    expect(verify).toHaveBeenCalledOnce();
    verify.mockRestore();
  });

  it('no acepta la contraseña del hash señuelo para un correo inexistente', async () => {
    await expect(loginUser.execute({ email: 'x@example.com', password: 'decoy-password' })).rejects.toThrow(
      UnauthorizedError,
    );
  });
});

describe('GetCurrentUser', () => {
  it('rechaza un token cuyo usuario ya no existe', async () => {
    await expect(new GetCurrentUser(users).execute('desconocido')).rejects.toThrow(UnauthorizedError);
  });
});
