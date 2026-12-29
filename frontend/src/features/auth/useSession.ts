import { useCallback, useEffect, useState } from 'react';
import { ApiError, authApi, messageOf } from '../../api/client';
import type { Session } from '../../api/types';

const STORAGE_KEY = 'taskflow.token';

export type SessionState =
  | { status: 'restoring'; token: string }
  | { status: 'unreachable'; token: string; message: string }
  | { status: 'anonymous'; notice?: string }
  | { status: 'active'; session: Session };

function initialState(): SessionState {
  const token = sessionStorage.getItem(STORAGE_KEY);
  return token ? { status: 'restoring', token } : { status: 'anonymous' };
}

export function useSession() {
  const [state, setState] = useState<SessionState>(initialState);
  const restoringToken = state.status === 'restoring' ? state.token : null;

  const start = useCallback((session: Session) => {
    sessionStorage.setItem(STORAGE_KEY, session.token);
    setState({ status: 'active', session });
  }, []);

  const end = useCallback((notice?: string) => {
    sessionStorage.removeItem(STORAGE_KEY);
    setState({ status: 'anonymous', notice });
  }, []);

  const retry = useCallback(() => {
    setState((current) => (current.status === 'unreachable' ? { status: 'restoring', token: current.token } : current));
  }, []);

  useEffect(() => {
    if (!restoringToken) return;
    let ignore = false;
    authApi.me(restoringToken).then(
      (user) => {
        if (!ignore) start({ token: restoringToken, user });
      },
      (error: unknown) => {
        if (ignore) return;
        if (error instanceof ApiError && error.status === 401) end('Tu sesión ha expirado. Vuelve a entrar.');
        else setState({ status: 'unreachable', token: restoringToken, message: messageOf(error) });
      },
    );
    return () => {
      ignore = true;
    };
  }, [restoringToken, start, end]);

  return { state, start, end, retry };
}
