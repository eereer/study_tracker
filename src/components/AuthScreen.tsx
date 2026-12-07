import { useState, type FormEvent } from 'react';
import { ExternalLink, Lock, ShieldCheck, UserPlus } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';
import type { User } from '../types.ts';

interface AuthScreenProps {
  hasUsers: boolean;
  registrationEnabled: boolean;
  onAuthenticated: (user: User) => void;
}

export function AuthScreen({
  hasUsers,
  registrationEnabled,
  onAuthenticated,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>(hasUsers ? 'login' : 'register');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'register') {
        const res = await api.register({ username, displayName, password });
        onAuthenticated(res.user);
      } else {
        const res = await api.login({ username, password });
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="card auth-card stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="brand" style={{ padding: 0 }}>
            <div className="brand-mark">SO</div>
            <div className="brand-text">
              <span className="brand-title">Semester OS</span>
              <span className="brand-sub">Personal Academic Command Center</span>
            </div>
          </div>
          <span className="badge badge-accent">
            <ShieldCheck size={13} />
            Local SQLite Auth
          </span>
        </div>

        <p className="card-subtitle">
          {mode === 'register'
            ? 'Create your personal Semester OS account to initialize your 48-hour buffer and trackers.'
            : 'Sign in to access your buffered deadlines, Sunday previews, and Pre-Med milestones.'}
        </p>

        {error && <div className="error-banner">{error}</div>}

        <form onSubmit={handleSubmit} className="stack">
          <div>
            <label className="field-label" htmlFor="auth-username">
              Username
            </label>
            <input
              id="auth-username"
              className="input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. alex"
              autoComplete="username"
              required
            />
          </div>

          {mode === 'register' && (
            <div>
              <label className="field-label" htmlFor="auth-display">
                Display Name
              </label>
              <input
                id="auth-display"
                className="input"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your name"
              />
            </div>
          )}

          <div>
            <label className="field-label" htmlFor="auth-password">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              required
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={loading}>
            {mode === 'register' ? <UserPlus size={16} /> : <Lock size={16} />}
            {loading
              ? 'Working...'
              : mode === 'register'
                ? 'Create Personal Account'
                : 'Sign In'}
          </button>
        </form>

        {registrationEnabled && (
          <div className="row" style={{ justifyContent: 'center', marginTop: 4 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setError(null);
                setMode(mode === 'login' ? 'register' : 'login');
              }}
            >
              {mode === 'login'
                ? 'Need an account? Create one'
                : 'Already have an account? Sign in'}
            </button>
          </div>
        )}

        <div
          className="row"
          style={{
            justifyContent: 'center',
            paddingTop: 12,
            borderTop: '1px solid var(--border-subtle)',
            fontSize: 12,
          }}
        >
          <a
            className="footer-link"
            href="https://github.com/eereer/study_tracker_extension"
            target="_blank"
            rel="noreferrer"
          >
            Brightspace Extension (Chrome &amp; Firefox)
            <ExternalLink size={12} />
          </a>
        </div>
      </div>
    </div>
  );
}
