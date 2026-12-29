import { type FormEvent, useState } from 'react';
import { ApiError, authApi, messageOf } from '../../api/client';
import type { Session } from '../../api/types';
import { Alert } from '../../components/Alert';
import { ColdStartHint } from '../../components/ColdStartHint';

interface AuthScreenProps {
  notice?: string;
  onAuthenticated: (session: Session) => void;
}

export function AuthScreen({ notice, onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const isRegister = mode === 'register';
  const fields = error instanceof ApiError ? error.fields : {};

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const credentials = { email: String(form.get('email')), password: String(form.get('password')) };
    setSubmitting(true);
    setError(null);
    try {
      const session = isRegister
        ? await authApi.register({ name: String(form.get('name')), ...credentials })
        : await authApi.login(credentials);
      onAuthenticated(session);
    } catch (reason) {
      setError(reason);
      setSubmitting(false);
    }
  }

  function switchMode() {
    setMode(isRegister ? 'login' : 'register');
    setError(null);
  }

  return (
    <main className="auth">
      <p className="brand">TaskFlow</p>
      <form className="card form" onSubmit={submit}>
        <h1>{isRegister ? 'Crear cuenta' : 'Iniciar sesión'}</h1>
        {notice && !error && <p className="notice">{notice}</p>}
        {error !== null && <Alert message={messageOf(error)} />}
        {isRegister && (
          <label className="field">
            Nombre
            <input name="name" autoComplete="name" required maxLength={100} />
            {fields.name && <small className="field-error">{fields.name}</small>}
          </label>
        )}
        <label className="field">
          Correo electrónico
          <input name="email" type="email" autoComplete="email" required maxLength={254} />
          {fields.email && <small className="field-error">{fields.email}</small>}
        </label>
        <label className="field">
          Contraseña
          <input
            name="password"
            type="password"
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            required
            minLength={isRegister ? 8 : undefined}
          />
          {isRegister && !fields.password && <small>Mínimo 8 caracteres</small>}
          {fields.password && <small className="field-error">{fields.password}</small>}
        </label>
        <button className="button button-primary" disabled={submitting}>
          {submitting ? 'Enviando…' : isRegister ? 'Crear cuenta' : 'Entrar'}
        </button>
        {submitting && <ColdStartHint />}
      </form>
      <p>
        {isRegister ? '¿Ya tienes cuenta?' : '¿Aún no tienes cuenta?'}{' '}
        <button type="button" className="link" onClick={switchMode} disabled={submitting}>
          {isRegister ? 'Inicia sesión' : 'Regístrate'}
        </button>
      </p>
    </main>
  );
}
