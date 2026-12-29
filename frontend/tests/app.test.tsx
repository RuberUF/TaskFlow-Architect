import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Report, Task } from '../src/api/types';
import { App } from '../src/App';
import { formatDuration } from '../src/features/reports/format';

const USER = { id: 'u1', name: 'Ana', email: 'ana@example.com', createdAt: '2026-01-01T00:00:00Z' };
const TASK: Task = {
  id: 't1',
  title: 'Preparar informe',
  description: '',
  status: 'PENDING',
  priority: 'HIGH',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  completedAt: null,
};
const REPORT: Report = {
  generatedAt: '2026-01-01T00:00:00Z',
  periodDays: 7,
  summary: {
    totalTasks: 4,
    pendingTasks: 1,
    inProgressTasks: 0,
    completedTasks: 3,
    completionPercentage: 75,
    averageResolutionSeconds: 5400,
  },
  createdByDay: [{ date: '2026-01-01', count: 4 }],
  events: { pending: 0, processed: 7, failed: 0 },
};

type Reply = { status: number; body?: unknown } | 'offline';

let tasks: Task[];
let overrides: Record<string, Reply>;
const fetchMock = vi.fn<typeof fetch>();

function defaultReply(route: string): Reply {
  if (route === 'POST /auth/login') return { status: 200, body: { data: { token: 'jwt', user: USER } } };
  if (route === 'GET /auth/me') return { status: 200, body: { data: USER } };
  if (route === 'GET /reports') return { status: 200, body: { data: REPORT } };
  if (route === 'GET /tasks') {
    const pagination = { page: 1, pageSize: 10, total: tasks.length, totalPages: tasks.length ? 1 : 0 };
    return { status: 200, body: { data: tasks, pagination } };
  }
  if (route.startsWith('DELETE ')) {
    tasks = [];
    return { status: 204 };
  }
  return { status: 200, body: { data: TASK } };
}

function requestsTo(method: string, path: string) {
  return fetchMock.mock.calls.filter(
    ([url, init]) => init?.method === method && String(url).startsWith(`/api${path}`),
  );
}

beforeEach(() => {
  tasks = [TASK];
  overrides = {};
  sessionStorage.clear();
  fetchMock.mockReset().mockImplementation(async (url, init) => {
    const route = `${init?.method} ${String(url).replace('/api', '').split('?')[0]}`;
    const reply = overrides[route] ?? defaultReply(route);
    if (reply === 'offline') throw new TypeError('Failed to fetch');
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status });
  });
  vi.stubGlobal('fetch', fetchMock);
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
});

afterEach(cleanup);

function openDashboard() {
  sessionStorage.setItem('taskflow.token', 'jwt');
  render(<App />);
}

describe('sesión', () => {
  it('inicia y cierra sesión', async () => {
    render(<App />);
    await userEvent.type(screen.getByLabelText('Correo electrónico'), 'ana@example.com');
    await userEvent.type(screen.getByLabelText('Contraseña'), 'secreta-123');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText('Preparar informe')).toBeTruthy();
    expect(sessionStorage.getItem('taskflow.token')).toBe('jwt');
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeTruthy();
    expect(sessionStorage.getItem('taskflow.token')).toBeNull();
  });

  it('muestra los errores de validación junto a cada campo', async () => {
    const details = [{ field: 'email', message: 'El correo no es válido' }];
    overrides['POST /auth/login'] = { status: 400, body: { error: { message: 'Datos no válidos', details } } };
    render(<App />);
    await userEvent.type(screen.getByLabelText('Correo electrónico'), 'ana@example.com');
    await userEvent.type(screen.getByLabelText('Contraseña'), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('El correo no es válido')).toBeTruthy();
  });

  it('vuelve al inicio de sesión si el token caduca', async () => {
    overrides['GET /tasks'] = { status: 401, body: { error: { message: 'expirado' } } };
    openDashboard();
    expect(await screen.findByText(/Tu sesión ha expirado/)).toBeTruthy();
    expect(sessionStorage.getItem('taskflow.token')).toBeNull();
  });

  it('conserva la sesión si falla la conexión y permite reintentar', async () => {
    overrides['GET /auth/me'] = 'offline';
    openDashboard();
    expect(await screen.findByText(/No hay conexión/)).toBeTruthy();
    expect(sessionStorage.getItem('taskflow.token')).toBe('jwt');
    overrides = {};
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Preparar informe')).toBeTruthy();
  });
});

describe('tareas', () => {
  it('muestra el estado vacío', async () => {
    tasks = [];
    openDashboard();
    expect(await screen.findByText('Todavía no tienes tareas.')).toBeTruthy();
  });

  it('crea una tarea y actualiza la lista y el reporte', async () => {
    openDashboard();
    await screen.findByText('Preparar informe');
    await userEvent.click(screen.getByRole('button', { name: 'Nueva tarea' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Título'), 'Otra');
    await userEvent.selectOptions(within(dialog).getByLabelText('Prioridad'), 'LOW');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Crear tarea' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const [[, init] = []] = requestsTo('POST', '/tasks');
    expect(JSON.parse(String(init?.body))).toEqual({ title: 'Otra', description: '', priority: 'LOW' });
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer jwt');
    await waitFor(() => expect(requestsTo('GET', '/reports')).toHaveLength(2));
  });

  it('cambia el estado y filtra', async () => {
    openDashboard();
    await userEvent.selectOptions(await screen.findByLabelText('Estado de Preparar informe'), 'COMPLETED');
    expect(requestsTo('PATCH', '/tasks/t1/status')).toHaveLength(1);
    await userEvent.selectOptions(screen.getByLabelText('Prioridad'), 'HIGH');
    await waitFor(() => expect(String(fetchMock.mock.lastCall?.[0])).toContain('priority=HIGH'));
  });

  it('pide confirmación antes de eliminar', async () => {
    openDashboard();
    await userEvent.click(await screen.findByRole('button', { name: 'Eliminar Preparar informe' }));
    expect(requestsTo('DELETE', '/tasks')).toHaveLength(0);
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar' }));
    expect(await screen.findByText('Todavía no tienes tareas.')).toBeTruthy();
    expect(requestsTo('DELETE', '/tasks/t1')).toHaveLength(1);
  });
});

describe('reporte', () => {
  it('muestra las métricas del worker', async () => {
    openDashboard();
    expect(await screen.findByText('75 %')).toBeTruthy();
    expect(screen.getByText('1,5 h')).toBeTruthy();
    expect(screen.getByText(/7 procesados/)).toBeTruthy();
  });

  it('las tareas siguen disponibles si el worker está iniciándose', async () => {
    overrides['GET /reports'] = { status: 503, body: { error: { message: 'no disponible' } } };
    openDashboard();
    expect(await screen.findByText(/servicio de reportes se está iniciando/)).toBeTruthy();
    expect(screen.getByText('Preparar informe')).toBeTruthy();
  });

  it.each([
    [null, 'Sin datos'],
    [0.4, '< 1 s'],
    [12.4, '12 s'],
    [90, '1,5 min'],
    [172_800, '2 d'],
  ])('formatea %s segundos', (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });
});
