export type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH';

export interface User {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

export interface Session {
  token: string;
  user: User;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface TaskInput {
  title: string;
  description: string;
  priority: TaskPriority;
}

export interface TaskFilters {
  status: TaskStatus | '';
  priority: TaskPriority | '';
}

export interface TaskPage {
  data: Task[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface Report {
  generatedAt: string;
  periodDays: number;
  summary: {
    totalTasks: number;
    pendingTasks: number;
    inProgressTasks: number;
    completedTasks: number;
    completionPercentage: number;
    averageResolutionSeconds: number | null;
  };
  createdByDay: { date: string; count: number }[];
  events: { pending: number; processed: number; failed: number };
}
