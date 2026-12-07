import type {
  AdvisingQuestion,
  Assignment,
  AuthMeResponse,
  ConsistencySummary,
  LhcHoursEntry,
  PreMedSummary,
  RevisionSession,
  RsoEvent,
  SemesterSettings,
  SyncKeyMetadata,
  SyncLog,
  Tangent,
  TodoItem,
  TodoPriority,
  TodoStatus,
  User,
} from '../types.ts';

const CSRF_HEADER = { 'X-Requested-With': 'SemesterOSApp' };

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);

  if (method !== 'GET' && method !== 'HEAD') {
    headers.set('X-Requested-With', CSRF_HEADER['X-Requested-With']);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
  }

  const res = await fetch(path, {
    ...init,
    credentials: 'same-origin',
    headers,
  });

  const text = await res.text();
  const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};

  if (!res.ok) {
    const message = typeof data.error === 'string' ? data.error : `Request failed (${res.status})`;
    throw new ApiError(res.status, message);
  }

  return data as T;
}

export const api = {
  getMe: () => request<AuthMeResponse>('/api/auth/me'),
  register: (payload: { username: string; displayName: string; password: string }) =>
    request<{ user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { username: string; password: string }) =>
    request<{ user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  getAssignments: () => request<{ assignments: Assignment[] }>('/api/assignments'),
  createAssignment: (payload: {
    title: string;
    course_name: string;
    item_type: string;
    official_due_date: string;
    notes?: string;
    pre_lecture_notes?: string;
    url?: string;
  }) =>
    request<{ assignment: Assignment }>('/api/assignments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAssignment: (
    id: number,
    payload: Partial<{
      title: string;
      course_name: string;
      item_type: string;
      official_due_date: string;
      status: 'pending' | 'completed';
      notes: string;
      pre_lecture_notes: string;
      preview_completed: boolean;
      url: string | null;
    }>
  ) =>
    request<{ assignment: Assignment }>(`/api/assignments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteAssignment: (id: number) =>
    request<{ ok: boolean }>(`/api/assignments/${id}`, { method: 'DELETE' }),

  getTodos: () => request<{ todos: TodoItem[] }>('/api/todos'),
  createTodo: (payload: {
    title: string;
    notes?: string;
    category?: string;
    priority?: TodoPriority;
    due_date?: string | null;
  }) =>
    request<{ todo: TodoItem }>('/api/todos', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTodo: (
    id: number,
    payload: Partial<{
      title: string;
      notes: string;
      category: string;
      priority: TodoPriority;
      due_date: string | null;
      status: TodoStatus;
    }>
  ) =>
    request<{ todo: TodoItem }>(`/api/todos/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteTodo: (id: number) =>
    request<{ ok: boolean }>(`/api/todos/${id}`, { method: 'DELETE' }),
  clearCompletedTodos: () =>
    request<{ ok: boolean; deleted: number }>('/api/todos/completed', { method: 'DELETE' }),

  getConsistency: (weeks = 6) =>
    request<ConsistencySummary>(`/api/analytics/consistency?weeks=${weeks}`),

  getTangents: () => request<{ tangents: Tangent[] }>('/api/tangents'),
  createTangent: (payload: { content: string; category: string }) =>
    request<{ tangent: Tangent }>('/api/tangents', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTangent: (id: number, payload: { status?: 'parked' | 'reviewed'; content?: string }) =>
    request<{ tangent: Tangent }>(`/api/tangents/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteTangent: (id: number) =>
    request<{ ok: boolean }>(`/api/tangents/${id}`, { method: 'DELETE' }),

  getRevisionSessions: () =>
    request<{ sessions: RevisionSession[] }>('/api/revision-sessions'),
  createRevisionSession: (payload: {
    assignment_id?: number | null;
    label: string;
    duration_minutes: number;
    completed_boundary: boolean;
  }) =>
    request<{ session: RevisionSession }>('/api/revision-sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getPreMedSummary: () => request<PreMedSummary>('/api/premed/summary'),
  addLhcHours: (payload: { entry_date: string; hours: number; activity: string; notes?: string }) =>
    request<{ entry: LhcHoursEntry }>('/api/premed/lhc-hours', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteLhcHours: (id: number) =>
    request<{ ok: boolean }>(`/api/premed/lhc-hours/${id}`, { method: 'DELETE' }),

  addRsoEvent: (payload: { title: string; organization: string; event_date: string; notes?: string }) =>
    request<{ event: RsoEvent }>('/api/premed/rso-events', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteRsoEvent: (id: number) =>
    request<{ ok: boolean }>(`/api/premed/rso-events/${id}`, { method: 'DELETE' }),

  updateResumeReview: (payload: {
    status: 'not_started' | 'scheduled' | 'completed';
    date: string | null;
    notes: string;
  }) =>
    request<{ resumeReview: { status: string; date: string | null; notes: string } }>(
      '/api/premed/resume-review',
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  addAdvisingQuestion: (payload: {
    question: string;
    category: string;
    meeting_date?: string | null;
  }) =>
    request<{ question: AdvisingQuestion }>('/api/premed/advising-questions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAdvisingQuestion: (
    id: number,
    payload: Partial<{
      question: string;
      category: string;
      status: 'open' | 'asked' | 'resolved';
      answer_notes: string;
      meeting_date: string | null;
    }>
  ) =>
    request<{ question: AdvisingQuestion }>(`/api/premed/advising-questions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteAdvisingQuestion: (id: number) =>
    request<{ ok: boolean }>(`/api/premed/advising-questions/${id}`, { method: 'DELETE' }),

  getSemesterSettings: () => request<{ settings: SemesterSettings }>('/api/settings/semester'),
  updateSemesterSettings: (payload: Partial<SemesterSettings>) =>
    request<{ settings: SemesterSettings }>('/api/settings/semester', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getSyncKey: () => request<{ syncKey: SyncKeyMetadata | null }>('/api/settings/sync-key'),
  generateSyncKey: () =>
    request<{ apiKey: string; syncKey: SyncKeyMetadata }>('/api/settings/sync-key', {
      method: 'POST',
    }),
  revokeSyncKey: () =>
    request<{ ok: boolean }>('/api/settings/sync-key', { method: 'DELETE' }),
  getSyncStatus: () => request<{ lastSync: SyncLog | null }>('/api/sync/status'),
};
