import { useState, type FormEvent } from 'react';
import { Check, Lightbulb, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { formatDeadline } from '../lib/date.ts';
import type { Tangent } from '../types.ts';

interface TangentDrawerProps {
  open: boolean;
  tangents: Tangent[];
  onClose: () => void;
  onCreate: (payload: { content: string; category: string }) => Promise<void>;
  onToggleStatus: (tangent: Tangent) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}

const CATEGORIES = ['curiosity', 'research', 'idea', 'errand'];

export function TangentDrawer({
  open,
  tangents,
  onClose,
  onCreate,
  onToggleStatus,
  onDelete,
}: TangentDrawerProps) {
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('curiosity');
  const [filter, setFilter] = useState<'parked' | 'reviewed' | 'all'>('parked');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const filtered = tangents.filter((t) => (filter === 'all' ? true : t.status === filter));
  const parkedCount = tangents.filter((t) => t.status === 'parked').length;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!content.trim()) return;
    setSubmitting(true);
    try {
      await onCreate({ content: content.trim(), category });
      setContent('');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <aside className="tangent-drawer" aria-label="Tangent Parking Lot">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="row" style={{ gap: 8 }}>
            <Lightbulb size={18} color="var(--warning)" />
            <h2 className="card-title" style={{ margin: 0 }}>
              Tangent Parking Lot
            </h2>
            <span className="badge badge-warning">{parkedCount} parked</span>
          </div>
          <button
            type="button"
            className="btn btn-icon btn-sm"
            aria-label="Close Tangent Parking Lot"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <p className="card-subtitle" style={{ margin: 0 }}>
          Dump curiosity rabbit-holes here so you stay in flow now and review them after studying.
        </p>

        <form onSubmit={handleSubmit} className="stack">
          <textarea
            className="textarea"
            style={{ minHeight: 66 }}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="e.g. Look up why proton-pump inhibitors alter Mg absorption..."
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit(e);
              }
            }}
          />
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <select
              className="select"
              style={{ width: 'auto' }}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
              <Plus size={14} /> Park Tangent
            </button>
          </div>
        </form>

        <div className="row">
          {(['parked', 'reviewed', 'all'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              className={`btn btn-sm ${filter === tab ? 'btn-primary' : ''}`}
              onClick={() => setFilter(tab)}
            >
              {tab === 'parked' ? 'Parked' : tab === 'reviewed' ? 'Reviewed' : 'All'}
            </button>
          ))}
        </div>

        <div className="tangent-list">
          {filtered.length === 0 ? (
            <p className="card-subtitle">No tangents in this view.</p>
          ) : (
            filtered.map((t) => (
              <div key={t.id} className="tangent-item">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="badge badge-purple">{t.category}</span>
                  <span className="deadline-official">{formatDeadline(t.created_at)}</span>
                </div>
                <div
                  style={{
                    fontSize: 13.5,
                    textDecoration: t.status === 'reviewed' ? 'line-through' : 'none',
                    opacity: t.status === 'reviewed' ? 0.7 : 1,
                  }}
                >
                  {t.content}
                </div>
                <div className="row" style={{ justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${t.status === 'parked' ? 'btn-success' : ''}`}
                    onClick={() => onToggleStatus(t)}
                  >
                    {t.status === 'parked' ? (
                      <>
                        <Check size={13} /> Mark Reviewed
                      </>
                    ) : (
                      <>
                        <RotateCcw size={13} /> Re-park
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    aria-label="Delete tangent"
                    onClick={() => onDelete(t.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </aside>
    </>
  );
}
