import { Alert } from './components/Alert';
import { ColdStartHint } from './components/ColdStartHint';
import { AuthScreen } from './features/auth/AuthScreen';
import { useSession } from './features/auth/useSession';
import { Dashboard } from './features/Dashboard';

export function App() {
  const { state, start, end, retry } = useSession();

  switch (state.status) {
    case 'active':
      return <Dashboard session={state.session} onEndSession={end} />;
    case 'anonymous':
      return <AuthScreen notice={state.notice} onAuthenticated={start} />;
    case 'restoring':
      return (
        <main className="auth" role="status">
          <p>Recuperando la sesión…</p>
          <ColdStartHint />
        </main>
      );
    case 'unreachable':
      return (
        <main className="auth">
          <Alert message={state.message} onRetry={retry} />
        </main>
      );
  }
}
