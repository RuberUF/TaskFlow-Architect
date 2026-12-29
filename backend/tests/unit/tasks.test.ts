import { beforeEach, describe, expect, it } from 'vitest';
import { ChangeTaskStatus } from '../../src/application/use-cases/tasks/change-task-status.js';
import { CreateTask } from '../../src/application/use-cases/tasks/create-task.js';
import { DeleteTask } from '../../src/application/use-cases/tasks/delete-task.js';
import { GetTask } from '../../src/application/use-cases/tasks/get-task.js';
import { ListTasks } from '../../src/application/use-cases/tasks/list-tasks.js';
import { UpdateTask } from '../../src/application/use-cases/tasks/update-task.js';
import { ConflictError, NotFoundError } from '../../src/shared/errors/app-error.js';
import { InMemoryOutbox, InMemoryTaskRepository, InMemoryUnitOfWork, RecordingNotifier } from '../support/fakes.js';

const OWNER = 'usuario-a';
const INTRUDER = 'usuario-b';

let tasks: InMemoryTaskRepository;
let outbox: InMemoryOutbox;
let notifier: RecordingNotifier;
let createTask: CreateTask;
let changeStatus: ChangeTaskStatus;

beforeEach(() => {
  tasks = new InMemoryTaskRepository();
  outbox = new InMemoryOutbox();
  notifier = new RecordingNotifier();
  const unitOfWork = new InMemoryUnitOfWork(tasks, outbox);
  createTask = new CreateTask(unitOfWork, notifier);
  changeStatus = new ChangeTaskStatus(tasks, unitOfWork, notifier);
});

describe('CreateTask', () => {
  it('aplica valores por defecto y registra TASK_CREATED', async () => {
    const task = await createTask.execute({ userId: OWNER, title: 'Informe' });

    expect(task.toProps()).toMatchObject({
      status: 'PENDING',
      priority: 'MEDIUM',
      description: '',
      completedAt: null,
      userId: OWNER,
    });
    expect(outbox.events).toMatchObject([{ type: 'TASK_CREATED', taskId: task.id, userId: OWNER }]);
    expect(notifier.notified).toEqual(outbox.events);
  });

  it('no guarda la tarea ni avisa al worker si falla el evento', async () => {
    outbox.failure = new Error('fallo de escritura');
    await expect(createTask.execute({ userId: OWNER, title: 'Informe' })).rejects.toThrow('fallo de escritura');
    expect(tasks.tasks.size).toBe(0);
    expect(notifier.notified).toHaveLength(0);
  });
});

describe('ListTasks', () => {
  it('devuelve solo las tareas propias que cumplen los filtros', async () => {
    await createTask.execute({ userId: OWNER, title: 'Alta', priority: 'HIGH' });
    await createTask.execute({ userId: OWNER, title: 'Baja', priority: 'LOW' });
    await createTask.execute({ userId: INTRUDER, title: 'Ajena', priority: 'HIGH' });

    const result = await new ListTasks(tasks).execute(OWNER, { priority: 'HIGH' }, { page: 1, pageSize: 10 });
    expect(result.total).toBe(1);
    expect(result.tasks[0]?.toProps().title).toBe('Alta');
  });
});

describe('UpdateTask', () => {
  it('modifica solo los campos indicados y no genera eventos', async () => {
    const task = await createTask.execute({ userId: OWNER, title: 'Informe', description: 'Original' });
    const updated = await new UpdateTask(tasks).execute(task.id, OWNER, { title: 'Informe final' });
    expect(updated.toProps()).toMatchObject({ title: 'Informe final', description: 'Original' });
    expect(outbox.events).toHaveLength(1);
  });
});

describe('ChangeTaskStatus', () => {
  it('registra completedAt y TASK_COMPLETED al completar', async () => {
    const task = await createTask.execute({ userId: OWNER, title: 'Informe' });
    const completed = await changeStatus.execute(task.id, OWNER, 'COMPLETED');

    const { completedAt } = completed.toProps();
    expect(completedAt).toBeInstanceOf(Date);
    expect(outbox.events[1]).toMatchObject({
      type: 'TASK_COMPLETED',
      taskId: task.id,
      payload: { completedAt: completedAt?.toISOString() },
    });
  });

  it('no genera evento al pasar a IN_PROGRESS', async () => {
    const task = await createTask.execute({ userId: OWNER, title: 'Informe' });
    await changeStatus.execute(task.id, OWNER, 'IN_PROGRESS');
    expect(outbox.events).toHaveLength(1);
  });

  it('completar dos veces genera un único evento', async () => {
    const task = await createTask.execute({ userId: OWNER, title: 'Informe' });
    await changeStatus.execute(task.id, OWNER, 'COMPLETED');
    await changeStatus.execute(task.id, OWNER, 'COMPLETED');
    expect(outbox.events.filter(({ type }) => type === 'TASK_COMPLETED')).toHaveLength(1);
  });

  it('limpia completedAt al reabrir', async () => {
    const task = await createTask.execute({ userId: OWNER, title: 'Informe' });
    await changeStatus.execute(task.id, OWNER, 'COMPLETED');
    const reopened = await changeStatus.execute(task.id, OWNER, 'PENDING');
    expect(reopened.toProps().completedAt).toBeNull();
  });

  it('falla con conflicto si otra petición cambió el estado antes', async () => {
    const task = await createTask.execute({ userId: OWNER, title: 'Informe' });
    tasks.saveStatus = async () => false;
    await expect(changeStatus.execute(task.id, OWNER, 'COMPLETED')).rejects.toThrow(ConflictError);
    expect(outbox.events).toHaveLength(1);
  });
});

describe('DeleteTask', () => {
  it('elimina la tarea y falla si se repite', async () => {
    const task = await createTask.execute({ userId: OWNER, title: 'Informe' });
    const deleteTask = new DeleteTask(tasks);
    await deleteTask.execute(task.id, OWNER);
    await expect(deleteTask.execute(task.id, OWNER)).rejects.toThrow(NotFoundError);
  });
});

describe('aislamiento entre usuarios', () => {
  it.each([
    ['consultar', (id: string) => new GetTask(tasks).execute(id, INTRUDER)],
    ['editar', (id: string) => new UpdateTask(tasks).execute(id, INTRUDER, { title: 'x' })],
    ['cambiar el estado', (id: string) => changeStatus.execute(id, INTRUDER, 'COMPLETED')],
    ['eliminar', (id: string) => new DeleteTask(tasks).execute(id, INTRUDER)],
  ])('no permite %s una tarea ajena', async (_action, attempt) => {
    const task = await createTask.execute({ userId: OWNER, title: 'Privada' });
    await expect(attempt(task.id)).rejects.toThrow(NotFoundError);
    expect(tasks.tasks.get(task.id)).toBe(task);
  });
});
