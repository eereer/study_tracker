import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  HeartPulse,
  ListTodo,
  Plus,
  Target,
} from 'lucide-react';
import { formatDateOnly, formatDeadline, formatRelativeBuffer, todayYmd } from '../lib/date.ts';
import type {
  Assignment,
  ConsistencySummary,
  NavView,
  PreMedSummary,
  TodoItem,
} from '../types.ts';

interface DashboardViewProps {
  assignments: Assignment[];
  todos: TodoItem[];
  consistency: ConsistencySummary | null;
  premed: PreMedSummary | null;
  onToggleStatus: (assignment: Assignment) => Promise<void>;
  onToggleTodo: (todo: TodoItem) => Promise<void>;
  onQuickAddTodo: (title: string) => Promise<void>;
  onNavigate: (view: NavView) => void;
}

export function DashboardView({
  assignments,
  todos,
  consistency,
  premed,
  onToggleStatus,
  onToggleTodo,
  onQuickAddTodo,
  onNavigate,
}: DashboardViewProps) {
  const [quickTodo, setQuickTodo] = useState('');
  const [addingTodo, setAddingTodo] = useState(false);

  const upcoming = assignments
    .filter((a) => a.status !== 'completed')
    .slice(0, 6);
  const openTodos = todos.filter((t) => t.status === 'pending').slice(0, 5);
  const today = todayYmd();

  async function handleQuickTodoSubmit(e: FormEvent) {
    e.preventDefault();
    if (!quickTodo.trim()) return;
    setAddingTodo(true);
    try {
      await onQuickAddTodo(quickTodo.trim());
      setQuickTodo('');
    } finally {
      setAddingTodo(false);
    }
  }

  const currentWeek = consistency?.currentWeek;
  const targetPct = consistency?.targetPct ?? 80;

  const assignmentsPct = currentWeek?.assignmentsPct;
  const previewsPct = currentWeek?.previewsPct;

  return (
    <div className="stack" style={{ gap: 20 }}>
      {/* Top KPI Cards */}
      <div className="grid-3">
        <div className="card stack">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="stat-label">Weekly 48h Buffer On-Time</span>
            <Target size={17} color="var(--accent-primary)" />
          </div>
          <div className="row" style={{ alignItems: 'baseline', justifyContent: 'space-between' }}>
            <span className="stat-value">
              {assignmentsPct === null || assignmentsPct === undefined ? '—' : `${assignmentsPct}%`}
            </span>
            <span
              className={`badge ${
                assignmentsPct === null || assignmentsPct === undefined
                  ? ''
                  : assignmentsPct >= targetPct
                    ? 'badge-success'
                    : 'badge-warning'
              }`}
            >
              Target {targetPct}%
            </span>
          </div>
          <div className="progress-track">
            <div
              className={`progress-fill ${
                (assignmentsPct ?? 0) >= targetPct ? 'success' : 'warning'
              }`}
              style={{ width: `${assignmentsPct ?? 0}%` }}
            />
          </div>
          <span className="card-subtitle">
            {currentWeek
              ? `${currentWeek.assignmentsOnTime} of ${currentWeek.assignmentsTotal} completed by personal due date`
              : 'No items due this week yet'}
          </span>
        </div>

        <div className="card stack">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="stat-label">Sunday Preview Ritual</span>
            <CalendarClock size={17} color="var(--purple)" />
          </div>
          <div className="row" style={{ alignItems: 'baseline', justifyContent: 'space-between' }}>
            <span className="stat-value">
              {previewsPct === null || previewsPct === undefined ? '—' : `${previewsPct}%`}
            </span>
            <span
              className={`badge ${
                previewsPct === null || previewsPct === undefined
                  ? ''
                  : previewsPct >= targetPct
                    ? 'badge-success'
                    : 'badge-purple'
              }`}
            >
              Target {targetPct}%
            </span>
          </div>
          <div className="progress-track">
            <div
              className={`progress-fill ${
                (previewsPct ?? 0) >= targetPct ? 'success' : ''
              }`}
              style={{ width: `${previewsPct ?? 0}%` }}
            />
          </div>
          <span className="card-subtitle">
            {currentWeek
              ? `${currentWeek.previewsCompleted} of ${currentWeek.previewsTotal} items previewed this week`
              : 'Add or sync upcoming topics'}
          </span>
        </div>

        <div className="card stack">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="stat-label">Week-10 &amp; LHC Snapshot</span>
            <HeartPulse size={17} color="var(--success)" />
          </div>
          <div className="row" style={{ alignItems: 'baseline', justifyContent: 'space-between' }}>
            <span className="stat-value">
              {premed ? `${premed.lhc.totalHours} / ${premed.lhc.targetHours}h` : '—'}
            </span>
            {premed && (
              <span className={`badge ${premed.lhc.onTrack ? 'badge-success' : 'badge-warning'}`}>
                Week {premed.countdown.currentWeek}/10 · {premed.countdown.daysRemaining}d left
              </span>
            )}
          </div>
          <div className="progress-track">
            <div
              className={`progress-fill ${premed?.lhc.onTrack ? 'success' : 'warning'}`}
              style={{
                width: `${
                  premed
                    ? Math.min(100, Math.round((premed.lhc.totalHours / premed.lhc.targetHours) * 100))
                    : 0
                }%`,
              }}
            />
          </div>
          <span className="card-subtitle">
            {premed
              ? `RSO events (${premed.rso.currentMonth}): ${premed.rso.currentMonthCount}/${premed.rso.monthlyTarget} · Need ${premed.lhc.requiredWeeklyPace}h/wk`
              : 'Loading Pre-Med metrics...'}
          </span>
        </div>
      </div>

      {/* 80% Consistency 6-Week Chart */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <CheckCircle2 size={17} color="var(--accent-primary)" />
              80% Consistency Tracker (6-Week Trend)
            </h2>
            <p className="card-subtitle">
              Tracks % of assignments finished on or before your 48-hour personal deadline and weekly lecture previews.
            </p>
          </div>
          <div className="row">
            <span className="badge badge-accent">Assignments On-Time</span>
            <span className="badge badge-purple">Lecture Previews</span>
            <span className="badge badge-warning">80% Target Line</span>
          </div>
        </div>

        <div className="consistency-chart">
          <div
            className="target-line-80"
            style={{ bottom: `calc(28px + (146px * ${targetPct / 100}))` }}
          >
            <span className="target-line-label">{targetPct}% Goal</span>
          </div>

          {(consistency?.weeks ?? []).map((wk) => (
            <div key={wk.weekStart} className="chart-col">
              <div className="chart-bars">
                <div
                  className="chart-bar-wrap"
                  title={`Assignments On-Time: ${wk.assignmentsPct ?? 0}% (${wk.assignmentsOnTime}/${wk.assignmentsTotal})`}
                >
                  <div
                    className="chart-bar assignments"
                    style={{ height: `${wk.assignmentsPct ?? 0}%` }}
                  />
                </div>
                <div
                  className="chart-bar-wrap"
                  title={`Previews Completed: ${wk.previewsPct ?? 0}% (${wk.previewsCompleted}/${wk.previewsTotal})`}
                >
                  <div
                    className="chart-bar previews"
                    style={{ height: `${wk.previewsPct ?? 0}%` }}
                  />
                </div>
              </div>
              <span className="chart-col-label">{wk.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Priority 48-Hour Buffer Queue */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <Clock size={17} color="var(--accent-primary)" />
              48-Hour Buffer Priority Queue
            </h2>
            <p className="card-subtitle">
              Your personal deadline (48h early) is shown first; official Brightspace due dates stay quietly underneath.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onNavigate('assignments')}
          >
            View All <ArrowRight size={14} />
          </button>
        </div>

        {upcoming.length === 0 ? (
          <p className="card-subtitle">
            All caught up! Add a manual item or sync Brightspace from the browser extension.
          </p>
        ) : (
          <div className="stack">
            {upcoming.map((item) => {
              const rel = formatRelativeBuffer(item.personal_due_date);
              return (
                <div key={item.id} className="assignment-card">
                  <button
                    type="button"
                    className={`check-btn ${item.status === 'completed' ? 'checked' : ''}`}
                    aria-label={`Mark ${item.title} completed`}
                    onClick={() => onToggleStatus(item)}
                  >
                    {item.status === 'completed' && <Check size={14} />}
                  </button>
                  <div className="assignment-body">
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <h3 className="assignment-title">{item.title}</h3>
                      <div className="row">
                        <span className="badge">{item.course_name}</span>
                        <span
                          className={`badge ${
                            rel.urgency === 'overdue'
                              ? 'badge-danger'
                              : rel.urgency === 'urgent'
                                ? 'badge-warning'
                                : 'badge-accent'
                          }`}
                        >
                          {rel.label}
                        </span>
                      </div>
                    </div>
                    <div className="deadline-primary">
                      Personal Target: {formatDeadline(item.personal_due_date)}
                    </div>
                    <div className="deadline-official">
                      Official Deadline: {formatDeadline(item.official_due_date)} · Source: {item.source}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Self To-Do List Quick Card */}
      <div className="card stack">
        <div className="card-header" style={{ marginBottom: 4 }}>
          <div>
            <h2 className="card-title">
              <ListTodo size={17} color="var(--accent-primary)" />
              Self To-Do List
            </h2>
            <p className="card-subtitle">
              Quick-capture personal tasks alongside your coursework.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onNavigate('todos')}
          >
            View All <ArrowRight size={14} />
          </button>
        </div>

        <form onSubmit={handleQuickTodoSubmit} className="row">
          <input
            className="input"
            style={{ flex: 1 }}
            value={quickTodo}
            onChange={(e) => setQuickTodo(e.target.value)}
            placeholder="Quick add a personal to-do..."
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={addingTodo}>
            <Plus size={14} /> {addingTodo ? 'Adding...' : 'Add'}
          </button>
        </form>

        {openTodos.length === 0 ? (
          <p className="card-subtitle">No open personal to-dos right now.</p>
        ) : (
          <div className="stack">
            {openTodos.map((todo) => {
              const isOverdue = Boolean(todo.due_date && todo.due_date < today);
              const priorityBadge =
                todo.priority === 'high'
                  ? 'badge-danger'
                  : todo.priority === 'medium'
                    ? 'badge-warning'
                    : 'badge-accent';

              return (
                <div key={todo.id} className="assignment-card">
                  <button
                    type="button"
                    className={`check-btn ${todo.status === 'completed' ? 'checked' : ''}`}
                    aria-label={`Complete ${todo.title}`}
                    onClick={() => onToggleTodo(todo)}
                  >
                    {todo.status === 'completed' && <Check size={14} />}
                  </button>
                  <div className="assignment-body">
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <span style={{ fontWeight: 600, fontSize: 14 }}>{todo.title}</span>
                      <div className="row">
                        <span className={`badge ${priorityBadge}`}>{todo.priority}</span>
                        <span className="badge badge-purple">{todo.category}</span>
                        {todo.due_date && (
                          <span className={`badge ${isOverdue ? 'badge-danger' : ''}`}>
                            Due {formatDateOnly(todo.due_date)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
