import { useEffect, useState, type FormEvent } from 'react';
import {
  Award,
  Calendar,
  FileCheck2,
  HeartPulse,
  MessageSquarePlus,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { formatDateOnly, todayYmd } from '../lib/date.ts';
import type { AdvisingQuestion, NavView, PreMedSummary } from '../types.ts';

interface PreMedTrackerViewProps {
  summary: PreMedSummary | null;
  onAddLhcHours: (payload: {
    entry_date: string;
    hours: number;
    activity: string;
    notes: string;
  }) => Promise<void>;
  onDeleteLhcHours: (id: number) => Promise<void>;
  onAddRsoEvent: (payload: {
    title: string;
    organization: string;
    event_date: string;
    notes: string;
  }) => Promise<void>;
  onDeleteRsoEvent: (id: number) => Promise<void>;
  onSaveResumeReview: (payload: {
    status: 'not_started' | 'scheduled' | 'completed';
    date: string | null;
    notes: string;
  }) => Promise<void>;
  onAddAdvisingQuestion: (payload: {
    question: string;
    category: string;
    meeting_date: string | null;
  }) => Promise<void>;
  onUpdateAdvisingQuestion: (
    id: number,
    payload: Partial<AdvisingQuestion>
  ) => Promise<void>;
  onDeleteAdvisingQuestion: (id: number) => Promise<void>;
  onNavigate: (view: NavView) => void;
}

export function PreMedTrackerView({
  summary,
  onAddLhcHours,
  onDeleteLhcHours,
  onAddRsoEvent,
  onDeleteRsoEvent,
  onSaveResumeReview,
  onAddAdvisingQuestion,
  onUpdateAdvisingQuestion,
  onDeleteAdvisingQuestion,
  onNavigate,
}: PreMedTrackerViewProps) {
  // LHC Hours state
  const [lhcDate, setLhcDate] = useState(todayYmd());
  const [lhcHours, setLhcHours] = useState('2.5');
  const [lhcActivity, setLhcActivity] = useState('');
  const [lhcNotes, setLhcNotes] = useState('');

  // RSO Event state
  const [rsoTitle, setRsoTitle] = useState('');
  const [rsoOrg, setRsoOrg] = useState('LHC / Pre-Med RSO');
  const [rsoDate, setRsoDate] = useState(todayYmd());
  const [rsoNotes, setRsoNotes] = useState('');

  // Resume Review state
  const [resumeStatus, setResumeStatus] = useState<'not_started' | 'scheduled' | 'completed'>(
    summary?.resumeReview.status ?? 'not_started'
  );
  const [resumeDate, setResumeDate] = useState(summary?.resumeReview.date ?? '');
  const [resumeNotes, setResumeNotes] = useState(summary?.resumeReview.notes ?? '');
  const [savingResume, setSavingResume] = useState(false);

  // Advising Question state
  const [advQuestion, setAdvQuestion] = useState('');
  const [advCategory, setAdvCategory] = useState('pre-med');
  const [advMeetingDate, setAdvMeetingDate] = useState('');
  const [answerDrafts, setAnswerDrafts] = useState<Record<number, string>>({});

  useEffect(() => {
    if (!summary) return;
    setResumeStatus(summary.resumeReview.status);
    setResumeDate(summary.resumeReview.date ?? '');
    setResumeNotes(summary.resumeReview.notes ?? '');
  }, [summary]);

  if (!summary) {
    return (
      <div className="card">
        <p className="card-subtitle">Loading Week-10 Countdown &amp; Pre-Med Tracker...</p>
      </div>
    );
  }

  const lhcPct = Math.min(
    100,
    Math.round((summary.lhc.totalHours / summary.lhc.targetHours) * 100)
  );

  async function handleLhcSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = Number.parseFloat(lhcHours);
    if (!lhcActivity.trim() || !Number.isFinite(parsed) || parsed <= 0) return;
    await onAddLhcHours({
      entry_date: lhcDate,
      hours: parsed,
      activity: lhcActivity.trim(),
      notes: lhcNotes.trim(),
    });
    setLhcActivity('');
    setLhcNotes('');
  }

  async function handleRsoSubmit(e: FormEvent) {
    e.preventDefault();
    if (!rsoTitle.trim() || !rsoOrg.trim()) return;
    await onAddRsoEvent({
      title: rsoTitle.trim(),
      organization: rsoOrg.trim(),
      event_date: rsoDate,
      notes: rsoNotes.trim(),
    });
    setRsoTitle('');
    setRsoNotes('');
  }

  async function handleResumeSubmit(e: FormEvent) {
    e.preventDefault();
    setSavingResume(true);
    try {
      await onSaveResumeReview({
        status: resumeStatus,
        date: resumeDate || null,
        notes: resumeNotes,
      });
    } finally {
      setSavingResume(false);
    }
  }

  async function handleAdvisingSubmit(e: FormEvent) {
    e.preventDefault();
    if (!advQuestion.trim()) return;
    await onAddAdvisingQuestion({
      question: advQuestion.trim(),
      category: advCategory,
      meeting_date: advMeetingDate || null,
    });
    setAdvQuestion('');
    setAdvMeetingDate('');
  }

  return (
    <div className="stack" style={{ gap: 20 }}>
      {/* Week-10 Countdown Banner */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <Calendar size={18} color="var(--accent-primary)" />
              Week-10 Cutoff Countdown — {summary.settings.semester_name}
            </h2>
            <p className="card-subtitle">
              Start: {formatDateOnly(summary.settings.semester_start_date)} · Week-10 Cutoff:{' '}
              {formatDateOnly(summary.settings.week10_cutoff_date)}
            </p>
          </div>
          <div className="row">
            <span className="badge badge-accent">
              Week {summary.countdown.currentWeek} of {summary.countdown.totalWeeks}
            </span>
            <span
              className={`badge ${
                summary.countdown.isPastCutoff ? 'badge-danger' : 'badge-success'
              }`}
            >
              {summary.countdown.isPastCutoff
                ? 'Cutoff reached'
                : `${summary.countdown.daysRemaining} days until cutoff`}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onNavigate('settings')}
            >
              Adjust Dates
            </button>
          </div>
        </div>
        <div className="progress-track">
          <div
            className="progress-fill"
            style={{ width: `${summary.countdown.progressPct}%` }}
          />
        </div>
      </div>

      {/* LHC Volunteering Hours + RSO Events */}
      <div className="grid-2">
        <div className="card stack">
          <div className="card-header" style={{ marginBottom: 4 }}>
            <div>
              <h3 className="card-title">
                <HeartPulse size={17} color="var(--success)" />
                20 LHC Volunteering Hours
              </h3>
              <p className="card-subtitle">
                Target pace: {summary.lhc.targetWeeklyPaceRange} toward Week-10 cutoff
              </p>
            </div>
            <span className={`badge ${summary.lhc.onTrack ? 'badge-success' : 'badge-warning'}`}>
              {summary.lhc.totalHours} / {summary.lhc.targetHours} hrs
            </span>
          </div>

          <div className="progress-track">
            <div
              className={`progress-fill ${summary.lhc.onTrack ? 'success' : 'warning'}`}
              style={{ width: `${lhcPct}%` }}
            />
          </div>

          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="card-subtitle">
              Actual pace: <strong>{summary.lhc.actualWeeklyPace} hrs/wk</strong>
            </span>
            <span className="card-subtitle">
              Needed pace: <strong>{summary.lhc.requiredWeeklyPace} hrs/wk</strong> ({summary.lhc.remainingHours}h left)
            </span>
          </div>

          <form onSubmit={handleLhcSubmit} className="stack" style={{ paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
            <div className="grid-2">
              <div>
                <label className="field-label" htmlFor="lhc-date">
                  Date
                </label>
                <input
                  id="lhc-date"
                  type="date"
                  className="input"
                  value={lhcDate}
                  onChange={(e) => setLhcDate(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="field-label" htmlFor="lhc-hours">
                  Hours
                </label>
                <input
                  id="lhc-hours"
                  type="number"
                  step="0.25"
                  min="0.25"
                  max="24"
                  className="input"
                  value={lhcHours}
                  onChange={(e) => setLhcHours(e.target.value)}
                  required
                />
              </div>
            </div>
            <input
              className="input"
              value={lhcActivity}
              onChange={(e) => setLhcActivity(e.target.value)}
              placeholder="Activity (e.g. Bronson Hospital clinic shift)"
              required
            />
            <div className="row">
              <input
                className="input"
                style={{ flex: 1 }}
                value={lhcNotes}
                onChange={(e) => setLhcNotes(e.target.value)}
                placeholder="Notes / reflection (optional)"
              />
              <button type="submit" className="btn btn-primary btn-sm">
                <Plus size={14} /> Log Hours
              </button>
            </div>
          </form>

          <div className="stack" style={{ maxHeight: 220, overflowY: 'auto' }}>
            {summary.lhc.entries.map((entry) => (
              <div key={entry.id} className="assignment-card" style={{ padding: '10px 12px' }}>
                <div className="assignment-body">
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <strong>{entry.activity}</strong>
                    <span className="badge badge-success">{entry.hours}h</span>
                  </div>
                  <div className="deadline-official">
                    {formatDateOnly(entry.entry_date)}
                    {entry.notes ? ` · ${entry.notes}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  aria-label="Delete LHC entry"
                  onClick={() => onDeleteLhcHours(entry.id)}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* 2+ RSO / LHC Events per Month */}
        <div className="card stack">
          <div className="card-header" style={{ marginBottom: 4 }}>
            <div>
              <h3 className="card-title">
                <Users size={17} color="var(--purple)" />
                2+ RSO / LHC Events per Month
              </h3>
              <p className="card-subtitle">
                Current month ({summary.rso.currentMonth}): {summary.rso.currentMonthCount} /{' '}
                {summary.rso.monthlyTarget} events
              </p>
            </div>
            <span
              className={`badge ${
                summary.rso.currentMonthCount >= summary.rso.monthlyTarget
                  ? 'badge-success'
                  : 'badge-purple'
              }`}
            >
              {summary.rso.currentMonthCount >= summary.rso.monthlyTarget
                ? 'Monthly Goal Met'
                : `${summary.rso.monthlyTarget - summary.rso.currentMonthCount} more this month`}
            </span>
          </div>

          <div className="row">
            {summary.rso.months.slice(0, 4).map((m) => (
              <span
                key={m.month}
                className={`badge ${m.met ? 'badge-success' : 'badge-warning'}`}
              >
                {m.month}: {m.count}/{m.target}
              </span>
            ))}
          </div>

          <form onSubmit={handleRsoSubmit} className="stack" style={{ paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
            <input
              className="input"
              value={rsoTitle}
              onChange={(e) => setRsoTitle(e.target.value)}
              placeholder="Event title (e.g. Pre-Med Suturing Workshop)"
              required
            />
            <div className="grid-2">
              <input
                className="input"
                value={rsoOrg}
                onChange={(e) => setRsoOrg(e.target.value)}
                placeholder="Organization"
                required
              />
              <input
                type="date"
                className="input"
                value={rsoDate}
                onChange={(e) => setRsoDate(e.target.value)}
                required
              />
            </div>
            <div className="row">
              <input
                className="input"
                style={{ flex: 1 }}
                value={rsoNotes}
                onChange={(e) => setRsoNotes(e.target.value)}
                placeholder="Takeaways / contacts (optional)"
              />
              <button type="submit" className="btn btn-primary btn-sm">
                <Plus size={14} /> Add Event
              </button>
            </div>
          </form>

          <div className="stack" style={{ maxHeight: 220, overflowY: 'auto' }}>
            {summary.rso.events.map((evt) => (
              <div key={evt.id} className="assignment-card" style={{ padding: '10px 12px' }}>
                <div className="assignment-body">
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <strong>{evt.title}</strong>
                    <span className="badge">{evt.organization}</span>
                  </div>
                  <div className="deadline-official">
                    {formatDateOnly(evt.event_date)}
                    {evt.notes ? ` · ${evt.notes}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  aria-label="Delete RSO event"
                  onClick={() => onDeleteRsoEvent(evt.id)}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Career Services Resume Review + Advising Questions Log */}
      <div className="grid-2">
        <div className="card stack">
          <div className="card-header" style={{ marginBottom: 4 }}>
            <div>
              <h3 className="card-title">
                <FileCheck2 size={17} color="var(--accent-primary)" />
                Career Services Resume Review
              </h3>
              <p className="card-subtitle">
                Required Pre-Med / LHC portfolio milestone
              </p>
            </div>
            <span
              className={`badge ${
                resumeStatus === 'completed'
                  ? 'badge-success'
                  : resumeStatus === 'scheduled'
                    ? 'badge-accent'
                    : 'badge-warning'
              }`}
            >
              {resumeStatus.replace('_', ' ')}
            </span>
          </div>

          <form onSubmit={handleResumeSubmit} className="stack">
            <div className="grid-2">
              <div>
                <label className="field-label" htmlFor="resume-status">
                  Status
                </label>
                <select
                  id="resume-status"
                  className="select"
                  value={resumeStatus}
                  onChange={(e) =>
                    setResumeStatus(
                      e.target.value as 'not_started' | 'scheduled' | 'completed'
                    )
                  }
                >
                  <option value="not_started">Not Started</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="resume-date">
                  Appointment / Review Date
                </label>
                <input
                  id="resume-date"
                  type="date"
                  className="input"
                  value={resumeDate}
                  onChange={(e) => setResumeDate(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="field-label" htmlFor="resume-notes">
                Feedback &amp; Action Items
              </label>
              <textarea
                id="resume-notes"
                className="textarea"
                value={resumeNotes}
                onChange={(e) => setResumeNotes(e.target.value)}
                placeholder="Reviewer feedback, clinical bullet refinements..."
              />
            </div>

            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-primary btn-sm" disabled={savingResume}>
                <Award size={14} /> {savingResume ? 'Saving...' : 'Save Milestone'}
              </button>
            </div>
          </form>
        </div>

        <div className="card stack">
          <div className="card-header" style={{ marginBottom: 4 }}>
            <div>
              <h3 className="card-title">
                <MessageSquarePlus size={17} color="var(--warning)" />
                Advising Questions Log
              </h3>
              <p className="card-subtitle">
                Capture questions before advisor meetings and record their answers
              </p>
            </div>
            <span className="badge">
              {summary.advisingQuestions.filter((q) => q.status === 'open').length} open
            </span>
          </div>

          <form onSubmit={handleAdvisingSubmit} className="stack">
            <input
              className="input"
              value={advQuestion}
              onChange={(e) => setAdvQuestion(e.target.value)}
              placeholder="e.g. Should I take Biochemistry before or alongside MCAT prep?"
              required
            />
            <div className="row">
              <select
                className="select"
                style={{ width: 'auto' }}
                value={advCategory}
                onChange={(e) => setAdvCategory(e.target.value)}
              >
                <option value="pre-med">Pre-Med</option>
                <option value="lhc">LHC Honors</option>
                <option value="scheduling">Course Scheduling</option>
                <option value="general">General</option>
              </select>
              <input
                type="date"
                className="input"
                style={{ width: 'auto', flex: 1 }}
                value={advMeetingDate}
                onChange={(e) => setAdvMeetingDate(e.target.value)}
                title="Target advising meeting date"
              />
              <button type="submit" className="btn btn-primary btn-sm">
                <Plus size={14} /> Add Question
              </button>
            </div>
          </form>

          <div className="stack" style={{ maxHeight: 280, overflowY: 'auto' }}>
            {summary.advisingQuestions.length === 0 ? (
              <p className="card-subtitle">No advising questions logged yet.</p>
            ) : (
              summary.advisingQuestions.map((q) => {
                const draft = answerDrafts[q.id] ?? q.answer_notes;
                return (
                  <div key={q.id} className="assignment-card" style={{ flexDirection: 'column', gap: 8 }}>
                    <div className="row" style={{ width: '100%', justifyContent: 'space-between' }}>
                      <strong style={{ fontSize: 13.5 }}>{q.question}</strong>
                      <div className="row">
                        <span className="badge badge-purple">{q.category}</span>
                        <select
                          className="select"
                          style={{ width: 'auto', padding: '3px 8px', fontSize: 12 }}
                          value={q.status}
                          onChange={(e) =>
                            onUpdateAdvisingQuestion(q.id, {
                              status: e.target.value as AdvisingQuestion['status'],
                            })
                          }
                        >
                          <option value="open">Open</option>
                          <option value="asked">Asked</option>
                          <option value="resolved">Resolved</option>
                        </select>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          aria-label="Delete question"
                          onClick={() => onDeleteAdvisingQuestion(q.id)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>

                    <div className="row" style={{ width: '100%' }}>
                      <input
                        className="input"
                        style={{ flex: 1, fontSize: 12.5, padding: '6px 10px' }}
                        value={draft}
                        onChange={(e) =>
                          setAnswerDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        placeholder="Advisor answer / notes..."
                      />
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() =>
                          onUpdateAdvisingQuestion(q.id, { answer_notes: draft })
                        }
                      >
                        Save Note
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
