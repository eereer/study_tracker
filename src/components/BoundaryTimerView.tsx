import { useEffect, useRef, useState } from 'react';
import { BellRing, Lock, Pause, Play, RotateCcw, ShieldAlert } from 'lucide-react';
import { formatDeadline } from '../lib/date.ts';
import type { Assignment, RevisionSession } from '../types.ts';

interface BoundaryTimerViewProps {
  assignments: Assignment[];
  sessions: RevisionSession[];
  defaultMinutes: number;
  onDefaultMinutesChange: (minutes: number) => void;
  onLogSession: (payload: {
    assignment_id: number | null;
    label: string;
    duration_minutes: number;
    completed_boundary: boolean;
  }) => Promise<void>;
}

const PRESET_MINUTES = [15, 25, 30, 45];

function playBoundaryTone(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, ctx.currentTime);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 1.15);
  } catch {
    // ignore Web Audio errors if blocked by browser autoplay policy
  }
}

export function BoundaryTimerView({
  assignments,
  sessions,
  defaultMinutes,
  onDefaultMinutesChange,
  onLogSession,
}: BoundaryTimerViewProps) {
  const [capMinutes, setCapMinutes] = useState(defaultMinutes);
  const [secondsLeft, setSecondsLeft] = useState(defaultMinutes * 60);
  const [running, setRunning] = useState(false);
  const [locked, setLocked] = useState(false);
  const [label, setLabel] = useState('Polishing completed work');
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>('');
  const loggedRef = useRef(false);

  useEffect(() => {
    if (!running || locked) return;

    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          setRunning(false);
          setLocked(true);
          playBoundaryTone();

          if (!loggedRef.current) {
            loggedRef.current = true;
            const assignmentId = selectedAssignmentId
              ? Number.parseInt(selectedAssignmentId, 10)
              : null;
            void onLogSession({
              assignment_id: Number.isFinite(assignmentId) ? assignmentId : null,
              label: label.trim() || 'Revision Cap',
              duration_minutes: capMinutes,
              completed_boundary: true,
            });
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [running, locked, capMinutes, label, selectedAssignmentId, onLogSession]);

  function applyCap(minutes: number) {
    if (running || locked) return;
    const clamped = Math.max(1, Math.min(180, minutes));
    setCapMinutes(clamped);
    setSecondsLeft(clamped * 60);
    onDefaultMinutesChange(clamped);
  }

  function handleReset() {
    setRunning(false);
    setLocked(false);
    loggedRef.current = false;
    setSecondsLeft(capMinutes * 60);
  }

  function handleAcknowledgeUnlock() {
    setLocked(false);
    loggedRef.current = false;
    setSecondsLeft(capMinutes * 60);
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <ShieldAlert size={18} color="var(--warning)" />
              Restorative Boundary Timer
            </h2>
            <p className="card-subtitle">
              Set a hard time cap when revising already-completed assignments. When the timer hits 00:00, it locks to protect your rest and prevent over-refining.
            </p>
          </div>
        </div>

        <div className="grid-2" style={{ marginBottom: 14 }}>
          <div>
            <label className="field-label" htmlFor="timer-label">
              Revision Focus
            </label>
            <input
              id="timer-label"
              className="input"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              disabled={running || locked}
              placeholder="What are you revising?"
            />
          </div>
          <div>
            <label className="field-label" htmlFor="timer-assignment">
              Link Assignment (optional)
            </label>
            <select
              id="timer-assignment"
              className="select"
              value={selectedAssignmentId}
              onChange={(e) => setSelectedAssignmentId(e.target.value)}
              disabled={running || locked}
            >
              <option value="">None (General Revision)</option>
              {assignments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.course_name}: {a.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="row" style={{ marginBottom: 10 }}>
          <span className="field-label" style={{ margin: 0 }}>
            Boundary Cap:
          </span>
          {PRESET_MINUTES.map((m) => (
            <button
              key={m}
              type="button"
              className={`btn btn-sm ${capMinutes === m ? 'btn-primary' : ''}`}
              disabled={running || locked}
              onClick={() => applyCap(m)}
            >
              {m} min
            </button>
          ))}
          <input
            type="number"
            min={1}
            max={180}
            className="input"
            style={{ width: 88 }}
            value={capMinutes}
            disabled={running || locked}
            aria-label="Custom minutes"
            onChange={(e) => applyCap(Number.parseInt(e.target.value || '1', 10))}
          />
          <span className="card-subtitle">min</span>
        </div>

        <div className="timer-shell">
          <div className={`timer-ring ${locked ? 'locked' : running ? 'running' : ''}`}>
            <span className="timer-clock">
              {mm}:{ss}
            </span>
            <span className="card-subtitle">
              {locked ? 'LOCKED' : running ? 'Boundary Active' : 'Ready'}
            </span>
          </div>

          {locked ? (
            <div className="timer-lock-banner" role="alert">
              <div className="row">
                <Lock size={18} />
                <strong>Boundary Reached — Revision Locked</strong>
                <BellRing size={18} />
              </div>
              <p style={{ margin: 0, fontSize: 13.5 }}>
                Your {capMinutes}-minute revision cap is complete and logged. Submit what you have, step away, and protect your evening rest.
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleAcknowledgeUnlock}
              >
                Acknowledge &amp; Stop Revising (Unlock)
              </button>
            </div>
          ) : (
            <div className="row">
              {!running ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setRunning(true)}
                >
                  <Play size={16} /> Start Boundary Timer
                </button>
              ) : (
                <button
                  type="button"
                  className="btn"
                  onClick={() => setRunning(false)}
                >
                  <Pause size={16} /> Pause
                </button>
              )}
              <button
                type="button"
                className="btn"
                onClick={handleReset}
              >
                <RotateCcw size={16} /> Reset
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3 className="card-title">Completed Boundary Sessions</h3>
          <span className="badge">{sessions.length} logged</span>
        </div>
        {sessions.length === 0 ? (
          <p className="card-subtitle">No boundary sessions logged yet.</p>
        ) : (
          <div className="stack">
            {sessions.map((s) => (
              <div key={s.id} className="assignment-card">
                <div className="assignment-body">
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <strong>{s.label}</strong>
                    <div className="row">
                      <span className="badge badge-accent">{s.duration_minutes} min cap</span>
                      <span className="badge badge-success">Boundary Honored</span>
                    </div>
                  </div>
                  <div className="deadline-official">
                    {s.assignment_title ? `${s.assignment_title} · ` : ''}
                    {formatDeadline(s.created_at)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
