import { useMemo, useState, type FormEvent } from 'react';
import { Check, ListTodo, Plus, Search, Trash2 } from 'lucide-react';
import { formatDateOnly, formatDeadline, todayYmd } from '../lib/date.ts';
import type { TodoItem, TodoPriority } from '../types.ts';

interface TodosViewProps {
  todos: TodoItem[];
  onCreate: (payload: {
    title: string;
    notes?: string;
    category?: string;
    priority?: TodoPriority;
    due_date?: string | null;
  }) => Promise<void>;
  onToggleStatus: (todo: TodoItem) => Promise<void>;
  onUpdateNotes: (id: number, notes: string) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  onClearCompleted: () => Promise<void>;
}

const CATEGORIES = ['personal', 'academics', 'pre-med', 'errands', 'health'];

export function TodosView({
  todos,
  onCreate,
  onToggleStatus,
  onUpdateNotes,
  onDelete,
  onClearCompleted,
}: TodosViewProps) {
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TodoPriority>('medium');
  const [category, setCategory] = useState('personal');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [statusFilter, setStatusFilter] = useState<'pending' | 'completed' | 'all'>('pending');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TodoPriority>('all');
  const [search, setSearch] = useState('');
  const [editingNotesId, setEditingNotesId] = useState<number | null>(null);
  const [notesDraft, setNotesDraft] = useState('');

  const today = todayYmd();
  const completedCount = useMemo(
    () => todos.filter((t) => t.status === 'completed').length,
    [todos]
  );
  const pendingCount = todos.length - completedCount;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return todos.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (q && !t.title.toLowerCase().includes(q) && !t.notes.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [todos, statusFilter, categoryFilter, priorityFilter, search]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      await onCreate({
        title: title.trim(),
        priority,
        category,
        due_date: dueDate || null,
        notes: notes.trim(),
      });
      setTitle('');
      setDueDate('');
      setNotes('');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <ListTodo size={18} color="var(--accent-primary)" />
              Self To-Do List
            </h2>
            <p className="card-subtitle">
              Track personal tasks, errands, and non-Brightspace action items separately from your 48-hour course buffer.
            </p>
          </div>
          <div className="row">
            <span className="badge badge-accent">{pendingCount} open</span>
            <span className="badge badge-success">{completedCount} done</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="stack">
          <div className="row">
            <input
              className="input"
              style={{ flex: 2, minWidth: 220 }}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Add a personal task (e.g. Email Dr. Kim, pick up prescription, clean desk)..."
              required
            />
            <select
              className="select"
              style={{ width: 'auto' }}
              value={priority}
              onChange={(e) => setPriority(e.target.value as TodoPriority)}
              aria-label="Priority"
            >
              <option value="high">High Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="low">Low Priority</option>
            </select>
            <select
              className="select"
              style={{ width: 'auto' }}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Category"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="date"
              className="input"
              style={{ width: 'auto' }}
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              aria-label="Due date"
            />
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              <Plus size={15} /> {submitting ? 'Adding...' : 'Add To-Do'}
            </button>
          </div>

          <input
            className="input"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional details / checklist notes..."
          />
        </form>
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <div className="row">
            {(['pending', 'completed', 'all'] as const).map((s) => (
              <button
                key={s}
                type="button"
                className={`btn btn-sm ${statusFilter === s ? 'btn-primary' : ''}`}
                onClick={() => setStatusFilter(s)}
              >
                {s === 'pending' ? 'Open' : s === 'completed' ? 'Completed' : 'All'}
              </button>
            ))}
            {completedCount > 0 && (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={onClearCompleted}
              >
                Clear Completed ({completedCount})
              </button>
            )}
          </div>

          <div className="row" style={{ flex: 1, justifyContent: 'flex-end' }}>
            <div style={{ position: 'relative', minWidth: 190 }}>
              <Search
                size={14}
                style={{ position: 'absolute', left: 10, top: 11, color: 'var(--text-muted)' }}
              />
              <input
                className="input"
                style={{ paddingLeft: 32 }}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search to-dos..."
              />
            </div>

            <select
              className="select"
              style={{ width: 'auto' }}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              className="select"
              style={{ width: 'auto' }}
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'all' | TodoPriority)}
            >
              <option value="all">All Priorities</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="card-subtitle">No to-do items match these filters.</p>
        ) : (
          <div className="stack">
            {filtered.map((item) => {
              const isOverdue = Boolean(
                item.due_date && item.status === 'pending' && item.due_date < today
              );
              const isEditing = editingNotesId === item.id;
              const priorityBadge =
                item.priority === 'high'
                  ? 'badge-danger'
                  : item.priority === 'medium'
                    ? 'badge-warning'
                    : 'badge-accent';

              return (
                <div
                  key={item.id}
                  className={`assignment-card ${item.status === 'completed' ? 'completed' : ''}`}
                >
                  <button
                    type="button"
                    className={`check-btn ${item.status === 'completed' ? 'checked' : ''}`}
                    aria-label={`Toggle ${item.title}`}
                    onClick={() => onToggleStatus(item)}
                  >
                    {item.status === 'completed' && <Check size={14} />}
                  </button>

                  <div className="assignment-body">
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <h3 className="assignment-title" style={{ margin: 0 }}>
                        {item.title}
                      </h3>
                      <div className="row">
                        <span className={`badge ${priorityBadge}`}>{item.priority}</span>
                        <span className="badge badge-purple">{item.category}</span>
                        {item.due_date && (
                          <span className={`badge ${isOverdue ? 'badge-danger' : ''}`}>
                            Due {formatDateOnly(item.due_date)}
                          </span>
                        )}
                      </div>
                    </div>

                    {item.completed_at && (
                      <div className="deadline-official">
                        Completed {formatDeadline(item.completed_at)}
                      </div>
                    )}

                    {isEditing ? (
                      <div className="stack" style={{ marginTop: 8 }}>
                        <textarea
                          className="textarea"
                          value={notesDraft}
                          onChange={(e) => setNotesDraft(e.target.value)}
                        />
                        <div className="row">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={async () => {
                              await onUpdateNotes(item.id, notesDraft);
                              setEditingNotesId(null);
                            }}
                          >
                            Save Notes
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setEditingNotesId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="row" style={{ marginTop: 8, justifyContent: 'space-between' }}>
                        <span className="card-subtitle">
                          {item.notes ? item.notes : 'No notes'}
                        </span>
                        <div className="row">
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              setEditingNotesId(item.id);
                              setNotesDraft(item.notes);
                            }}
                          >
                            Edit Notes
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            aria-label={`Delete ${item.title}`}
                            onClick={() => onDelete(item.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    )}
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
