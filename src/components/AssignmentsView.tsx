import { useMemo, useState, type FormEvent } from 'react';
import { Check, ExternalLink, Plus, Search, Trash2 } from 'lucide-react';
import {
  formatDeadline,
  formatRelativeBuffer,
  localInputToIso,
  previewPersonalFromLocalInput,
} from '../lib/date.ts';
import type { Assignment, AssignmentItemType } from '../types.ts';

interface AssignmentsViewProps {
  assignments: Assignment[];
  onCreate: (payload: {
    title: string;
    course_name: string;
    item_type: AssignmentItemType;
    official_due_date: string;
    notes: string;
  }) => Promise<void>;
  onToggleStatus: (assignment: Assignment) => Promise<void>;
  onUpdateNotes: (id: number, notes: string) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}

export function AssignmentsView({
  assignments,
  onCreate,
  onToggleStatus,
  onUpdateNotes,
  onDelete,
}: AssignmentsViewProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [courseName, setCourseName] = useState('');
  const [itemType, setItemType] = useState<AssignmentItemType>('assignment');
  const [officialLocal, setOfficialLocal] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'completed'>('pending');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'brightspace' | 'manual'>('all');
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [editingNotesId, setEditingNotesId] = useState<number | null>(null);
  const [notesDraft, setNotesDraft] = useState('');

  const courses = useMemo(() => {
    const set = new Set<string>();
    for (const a of assignments) set.add(a.course_name);
    return Array.from(set).sort();
  }, [assignments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assignments.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (sourceFilter !== 'all' && a.source !== sourceFilter) return false;
      if (courseFilter !== 'all' && a.course_name !== courseFilter) return false;
      if (q && !a.title.toLowerCase().includes(q) && !a.course_name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [assignments, statusFilter, sourceFilter, courseFilter, search]);

  const personalPreview = previewPersonalFromLocalInput(officialLocal);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !courseName.trim() || !officialLocal) return;
    setSubmitting(true);
    try {
      await onCreate({
        title: title.trim(),
        course_name: courseName.trim(),
        item_type: itemType,
        official_due_date: localInputToIso(officialLocal),
        notes: notes.trim(),
      });
      setTitle('');
      setCourseName('');
      setOfficialLocal('');
      setNotes('');
      setShowAdd(false);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="card">
        <div className="card-header" style={{ marginBottom: showAdd ? 16 : 0 }}>
          <div>
            <h2 className="card-title">48-Hour Buffer &amp; Assignments</h2>
            <p className="card-subtitle">
              Every deadline is automatically shifted 48 hours earlier into your personal due date.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowAdd((v) => !v)}
          >
            <Plus size={16} />
            {showAdd ? 'Close Form' : 'Add Manual Item'}
          </button>
        </div>

        {showAdd && (
          <form onSubmit={handleCreate} className="stack" style={{ paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
            <div className="grid-2">
              <div>
                <label className="field-label" htmlFor="add-title">
                  Title
                </label>
                <input
                  id="add-title"
                  className="input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Organic Chem Lab Report 4"
                  required
                />
              </div>
              <div>
                <label className="field-label" htmlFor="add-course">
                  Course Name
                </label>
                <input
                  id="add-course"
                  className="input"
                  value={courseName}
                  onChange={(e) => setCourseName(e.target.value)}
                  placeholder="e.g. CHEM 3750"
                  required
                />
              </div>
            </div>

            <div className="grid-2">
              <div>
                <label className="field-label" htmlFor="add-type">
                  Item Type
                </label>
                <select
                  id="add-type"
                  className="select"
                  value={itemType}
                  onChange={(e) => setItemType(e.target.value as AssignmentItemType)}
                >
                  <option value="assignment">Assignment</option>
                  <option value="quiz">Quiz / Exam</option>
                  <option value="content">Content / Reading</option>
                  <option value="lecture">Lecture Topic</option>
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="add-due">
                  Official Due Date &amp; Time
                </label>
                <input
                  id="add-due"
                  type="datetime-local"
                  className="input"
                  value={officialLocal}
                  onChange={(e) => setOfficialLocal(e.target.value)}
                  required
                />
                {personalPreview && (
                  <div className="deadline-official" style={{ color: 'var(--accent-primary)', marginTop: 4 }}>
                    Auto-calculated Personal Target (-48h): <strong>{personalPreview}</strong>
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="field-label" htmlFor="add-notes">
                Notes (optional)
              </label>
              <input
                id="add-notes"
                className="input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Rubric reminders, submission format..."
              />
            </div>

            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Saving...' : 'Save Buffered Item'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Filters */}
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
                {s === 'pending' ? 'Pending' : s === 'completed' ? 'Completed' : 'All'}
              </button>
            ))}
          </div>

          <div className="row" style={{ flex: 1, justifyContent: 'flex-end' }}>
            <div style={{ position: 'relative', minWidth: 200 }}>
              <Search
                size={14}
                style={{ position: 'absolute', left: 10, top: 11, color: 'var(--text-muted)' }}
              />
              <input
                className="input"
                style={{ paddingLeft: 32 }}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title or course..."
              />
            </div>

            <select
              className="select"
              style={{ width: 'auto' }}
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
            >
              <option value="all">All Courses</option>
              {courses.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              className="select"
              style={{ width: 'auto' }}
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as 'all' | 'brightspace' | 'manual')}
            >
              <option value="all">All Sources</option>
              <option value="brightspace">Brightspace</option>
              <option value="manual">Manual</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="card-subtitle">No assignments match these filters.</p>
        ) : (
          <div className="stack">
            {filtered.map((item) => {
              const rel = formatRelativeBuffer(item.personal_due_date);
              const isEditing = editingNotesId === item.id;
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
                      <div className="row" style={{ gap: 8 }}>
                        <h3 className="assignment-title" style={{ margin: 0 }}>
                          {item.title}
                        </h3>
                        {item.url && (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noreferrer"
                            title="Open in Brightspace"
                          >
                            <ExternalLink size={14} />
                          </a>
                        )}
                      </div>
                      <div className="row">
                        <span className="badge">{item.course_name}</span>
                        <span className="badge badge-purple">{item.item_type}</span>
                        <span
                          className={`badge ${
                            item.source === 'brightspace' ? 'badge-accent' : ''
                          }`}
                        >
                          {item.source}
                        </span>
                        {item.status !== 'completed' && (
                          <span
                            className={`badge ${
                              rel.urgency === 'overdue'
                                ? 'badge-danger'
                                : rel.urgency === 'urgent'
                                  ? 'badge-warning'
                                  : 'badge-success'
                            }`}
                          >
                            {rel.label}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="deadline-primary" style={{ marginTop: 4 }}>
                      Personal Due: {formatDeadline(item.personal_due_date)}
                    </div>
                    <div className="deadline-official">
                      Official Due: {formatDeadline(item.official_due_date)}
                      {item.completed_at ? ` · Completed ${formatDeadline(item.completed_at)}` : ''}
                    </div>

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
                          {item.notes ? item.notes : 'No notes yet'}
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
