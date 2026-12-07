import { useMemo, useState, type FormEvent } from 'react';
import { BookOpen, CalendarClock, CheckCircle2, Plus, Save } from 'lucide-react';
import { formatDeadline, localInputToIso } from '../lib/date.ts';
import type { Assignment, AssignmentItemType } from '../types.ts';

interface SundayPreviewViewProps {
  assignments: Assignment[];
  windowDays: 7 | 10;
  onWindowDaysChange: (days: 7 | 10) => void;
  onUpdatePreview: (
    id: number,
    payload: { pre_lecture_notes?: string; preview_completed?: boolean }
  ) => Promise<void>;
  onCreateLectureTopic: (payload: {
    title: string;
    course_name: string;
    item_type: AssignmentItemType;
    official_due_date: string;
    pre_lecture_notes: string;
  }) => Promise<void>;
}

export function SundayPreviewView({
  assignments,
  windowDays,
  onWindowDaysChange,
  onUpdatePreview,
  onCreateLectureTopic,
}: SundayPreviewViewProps) {
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [showAddTopic, setShowAddTopic] = useState(false);
  const [topicTitle, setTopicTitle] = useState('');
  const [topicCourse, setTopicCourse] = useState('');
  const [topicDate, setTopicDate] = useState('');
  const [topicNotes, setTopicNotes] = useState('');

  const upcomingItems = useMemo(() => {
    const nowMs = Date.now();
    const pastGraceMs = nowMs - 24 * 60 * 60 * 1000;
    const horizonMs = nowMs + windowDays * 24 * 60 * 60 * 1000;

    return assignments.filter((item) => {
      const personalMs = Date.parse(item.personal_due_date);
      const officialMs = Date.parse(item.official_due_date);
      const inPersonalWindow = personalMs >= pastGraceMs && personalMs <= horizonMs;
      const inOfficialWindow = officialMs >= pastGraceMs && officialMs <= horizonMs;
      return inPersonalWindow || inOfficialWindow;
    });
  }, [assignments, windowDays]);

  const previewDoneCount = upcomingItems.filter((i) => i.preview_completed === 1).length;
  const previewPct =
    upcomingItems.length > 0 ? Math.round((previewDoneCount / upcomingItems.length) * 100) : 0;

  async function handleAddTopic(e: FormEvent) {
    e.preventDefault();
    if (!topicTitle.trim() || !topicCourse.trim() || !topicDate) return;
    await onCreateLectureTopic({
      title: topicTitle.trim(),
      course_name: topicCourse.trim(),
      item_type: 'lecture',
      official_due_date: localInputToIso(topicDate),
      pre_lecture_notes: topicNotes.trim(),
    });
    setTopicTitle('');
    setTopicCourse('');
    setTopicDate('');
    setTopicNotes('');
    setShowAddTopic(false);
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <CalendarClock size={18} color="var(--purple)" />
              Sunday Preview Ritual ({windowDays}-Day Horizon)
            </h2>
            <p className="card-subtitle">
              Scan the next 7–10 days, jot pre-lecture notes &amp; office hours questions, and mark each preview complete toward your 80% consistency target.
            </p>
          </div>
          <div className="row">
            <button
              type="button"
              className={`btn btn-sm ${windowDays === 7 ? 'btn-primary' : ''}`}
              onClick={() => onWindowDaysChange(7)}
            >
              Next 7 Days
            </button>
            <button
              type="button"
              className={`btn btn-sm ${windowDays === 10 ? 'btn-primary' : ''}`}
              onClick={() => onWindowDaysChange(10)}
            >
              Next 10 Days
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowAddTopic((v) => !v)}
            >
              <Plus size={14} /> Add Lecture / Topic
            </button>
          </div>
        </div>

        <div className="stack" style={{ gap: 8 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="stat-label">
              Ritual Completion: {previewDoneCount} of {upcomingItems.length} previewed ({previewPct}%)
            </span>
            <span className={`badge ${previewPct >= 80 ? 'badge-success' : 'badge-warning'}`}>
              80% Consistency Target
            </span>
          </div>
          <div className="progress-track">
            <div
              className={`progress-fill ${previewPct >= 80 ? 'success' : 'warning'}`}
              style={{ width: `${previewPct}%` }}
            />
          </div>
        </div>

        {showAddTopic && (
          <form
            onSubmit={handleAddTopic}
            className="stack"
            style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border-subtle)' }}
          >
            <div className="grid-3">
              <div>
                <label className="field-label" htmlFor="topic-title">
                  Lecture / Topic Title
                </label>
                <input
                  id="topic-title"
                  className="input"
                  value={topicTitle}
                  onChange={(e) => setTopicTitle(e.target.value)}
                  placeholder="e.g. Ch. 14 Glycolysis & Gluconeogenesis"
                  required
                />
              </div>
              <div>
                <label className="field-label" htmlFor="topic-course">
                  Course
                </label>
                <input
                  id="topic-course"
                  className="input"
                  value={topicCourse}
                  onChange={(e) => setTopicCourse(e.target.value)}
                  placeholder="e.g. BIOS 3500"
                  required
                />
              </div>
              <div>
                <label className="field-label" htmlFor="topic-date">
                  Lecture / Target Date
                </label>
                <input
                  id="topic-date"
                  type="datetime-local"
                  className="input"
                  value={topicDate}
                  onChange={(e) => setTopicDate(e.target.value)}
                  required
                />
              </div>
            </div>
            <div>
              <label className="field-label" htmlFor="topic-notes">
                Initial Pre-Lecture Notes &amp; Office Hours Questions
              </label>
              <textarea
                id="topic-notes"
                className="textarea"
                value={topicNotes}
                onChange={(e) => setTopicNotes(e.target.value)}
                placeholder="Key terms to skim before class, questions to ask in office hours..."
              />
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-primary btn-sm">
                Add Topic to Preview
              </button>
            </div>
          </form>
        )}
      </div>

      {upcomingItems.length === 0 ? (
        <div className="card">
          <p className="card-subtitle">
            No assignments or lecture topics fall in the next {windowDays} days yet.
          </p>
        </div>
      ) : (
        <div className="stack">
          {upcomingItems.map((item) => {
            const currentNotes =
              drafts[item.id] !== undefined ? drafts[item.id] : item.pre_lecture_notes;
            const isDirty =
              drafts[item.id] !== undefined && drafts[item.id] !== item.pre_lecture_notes;
            const isPreviewed = item.preview_completed === 1;

            return (
              <div key={item.id} className="card stack">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <div className="row" style={{ gap: 8 }}>
                      <BookOpen size={16} color="var(--accent-primary)" />
                      <h3 className="assignment-title" style={{ margin: 0 }}>
                        {item.title}
                      </h3>
                      <span className="badge">{item.course_name}</span>
                      <span className="badge badge-purple">{item.item_type}</span>
                    </div>
                    <div className="deadline-primary" style={{ marginTop: 4 }}>
                      Personal Target: {formatDeadline(item.personal_due_date)}
                    </div>
                    <div className="deadline-official">
                      Official: {formatDeadline(item.official_due_date)}
                    </div>
                  </div>

                  <button
                    type="button"
                    className={`btn ${isPreviewed ? 'btn-success' : ''}`}
                    onClick={() =>
                      onUpdatePreview(item.id, { preview_completed: !isPreviewed })
                    }
                  >
                    <CheckCircle2 size={16} />
                    {isPreviewed ? 'Preview Completed' : 'Mark Preview Completed'}
                  </button>
                </div>

                <div>
                  <label className="field-label" htmlFor={`preview-notes-${item.id}`}>
                    Pre-Lecture Notes &amp; Office Hours Questions
                  </label>
                  <textarea
                    id={`preview-notes-${item.id}`}
                    className="textarea"
                    value={currentNotes}
                    onChange={(e) =>
                      setDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                    }
                    placeholder="Outline the main concepts, unclear steps, and specific questions for office hours..."
                  />
                </div>

                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="card-subtitle">
                    {isPreviewed && item.preview_completed_at
                      ? `Previewed ${formatDeadline(item.preview_completed_at)}`
                      : 'Not previewed yet'}
                  </span>
                  <button
                    type="button"
                    className={`btn btn-sm ${isDirty ? 'btn-primary' : ''}`}
                    disabled={!isDirty || savingId === item.id}
                    onClick={async () => {
                      setSavingId(item.id);
                      try {
                        await onUpdatePreview(item.id, { pre_lecture_notes: currentNotes });
                      } finally {
                        setSavingId(null);
                      }
                    }}
                  >
                    <Save size={14} />
                    {savingId === item.id ? 'Saving...' : isDirty ? 'Save Notes' : 'Saved'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
