import type { Report, Session, Task, TaskFilters, TaskInput, TaskPage, TaskStatus, User } from './types';

const BASE_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');
const PAGE_SIZE = 10;

export class ApiError extends Error {
  /** status 0 indica que no hubo respuesta del servidor. */
  constructor(
    readonly status: number,
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

interface ErrorBody {
  error?: { message?: string; details?: { field: string; message: string }[] };
}

async function request<T>(method: string, path: string, options: { token?: string; body?: unknown } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}/api${path}`, {
      method,
      headers: {
        ...(options.token && { Authorization: `Bearer ${options.token}` }),
        ...(options.body !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(0, 'No hay conexión con el servidor. Comprueba tu red y vuelve a intentarlo.');
  }
  if (response.status === 204) return undefined as T;

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw toApiError(response.status, body as ErrorBody | null);
  if (body === null) throw new ApiError(response.status, 'El servidor devolvió una respuesta inesperada.');
  return body as T;
}

function toApiError(status: number, body: ErrorBody | null): ApiError {
  const details = body?.error?.details ?? [];
  const fields = Object.fromEntries(details.map(({ field, message }) => [field, message]));
  return new ApiError(status, body?.error?.message ?? `El servidor respondió con un error (${status}).`, fields);
}

export const authApi = {
  login: (input: { email: string; password: string }) =>
    request<{ data: Session }>('POST', '/auth/login', { body: input }).then(({ data }) => data),
  register: (input: { name: string; email: string; password: string }) =>
    request<{ data: Session }>('POST', '/auth/register', { body: input }).then(({ data }) => data),
  me: (token: string) => request<{ data: User }>('GET', '/auth/me', { token }).then(({ data }) => data),
};

/** Cliente de la sesión activa. Avisa una vez cuando el servidor deja de aceptar el token. */
export class ApiClient {
  constructor(
    private readonly token: string,
    private readonly onSessionExpired: () => void,
  ) {}

  listTasks(filters: TaskFilters, page: number): Promise<TaskPage> {
    const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (filters.status) query.set('status', filters.status);
    if (filters.priority) query.set('priority', filters.priority);
    return this.send('GET', `/tasks?${query}`);
  }

  createTask(input: TaskInput): Promise<{ data: Task }> {
    return this.send('POST', '/tasks', input);
  }

  updateTask(id: string, input: TaskInput): Promise<{ data: Task }> {
    return this.send('PATCH', `/tasks/${id}`, input);
  }

  changeStatus(id: string, status: TaskStatus): Promise<{ data: Task }> {
    return this.send('PATCH', `/tasks/${id}/status`, { status });
  }

  deleteTask(id: string): Promise<void> {
    return this.send('DELETE', `/tasks/${id}`);
  }

  getReport(days: number): Promise<{ data: Report }> {
    return this.send('GET', `/reports?days=${days}`);
  }

  private async send<T>(method: string, path: string, body?: unknown): Promise<T> {
    try {
      return await request<T>(method, path, { token: this.token, body });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) this.onSessionExpired();
      throw error;
    }
  }
}

export function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Ocurrió un error inesperado.';
}
