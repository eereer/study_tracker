import { useEffect, useState, type FormEvent } from 'react';
import { Copy, ExternalLink, KeyRound, LogOut, RefreshCw, Save, Trash2 } from 'lucide-react';
import { formatDeadline } from '../lib/date.ts';
import type { SemesterSettings, SyncKeyMetadata, SyncLog, User } from '../types.ts';

interface SettingsViewProps {
  user: User;
  settings: SemesterSettings | null;
  syncKey: SyncKeyMetadata | null;
  lastSync: SyncLog | null;
  onSaveSettings: (payload: Partial<SemesterSettings>) => Promise<void>;
  onGenerateSyncKey: () => Promise<string>;
  onRevokeSyncKey: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export function SettingsView({
  user,
  settings,
  syncKey,
  lastSync,
  onSaveSettings,
  onGenerateSyncKey,
  onRevokeSyncKey,
  onLogout,
}: SettingsViewProps) {
  const [semesterName, setSemesterName] = useState(settings?.semester_name ?? 'Current Semester');
  const [startDate, setStartDate] = useState(settings?.semester_start_date ?? '');
  const [cutoffDate, setCutoffDate] = useState(settings?.week10_cutoff_date ?? '');
  const [lhcTarget, setLhcTarget] = useState(String(settings?.lhc_target_hours ?? 20));
  const [rsoTarget, setRsoTarget] = useState(String(settings?.rso_monthly_target ?? 2));
  const [consistencyTarget, setConsistencyTarget] = useState(
    String(settings?.consistency_target ?? 80)
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);

  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [rotatingKey, setRotatingKey] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setSemesterName(settings.semester_name);
    setStartDate(settings.semester_start_date);
    setCutoffDate(settings.week10_cutoff_date);
    setLhcTarget(String(settings.lhc_target_hours));
    setRsoTarget(String(settings.rso_monthly_target));
    setConsistencyTarget(String(settings.consistency_target));
  }, [settings]);

  async function handleGenerateOrRotate() {
    setRotatingKey(true);
    setCopied(false);
    try {
      const apiKey = await onGenerateSyncKey();
      setRevealedKey(apiKey);
    } finally {
      setRotatingKey(false);
    }
  }

  async function handleCopy() {
    if (!revealedKey) return;
    await navigator.clipboard.writeText(revealedKey);
    setCopied(true);
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsSavedMsg(null);
    try {
      await onSaveSettings({
        semester_name: semesterName.trim(),
        semester_start_date: startDate,
        week10_cutoff_date: cutoffDate,
        lhc_target_hours: Number.parseFloat(lhcTarget) || 20,
        rso_monthly_target: Number.parseInt(rsoTarget, 10) || 2,
        consistency_target: Number.parseInt(consistencyTarget, 10) || 80,
      });
      setSettingsSavedMsg('Semester settings updated.');
    } finally {
      setSavingSettings(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 20 }}>
      {/* Extension Sync API Key */}
      <div className="card stack">
        <div className="card-header" style={{ marginBottom: 4 }}>
          <div>
            <h2 className="card-title">
              <KeyRound size={18} color="var(--accent-primary)" />
              Brightspace Extension Sync API Key
            </h2>
            <p className="card-subtitle">
              Generate or rotate a personal Bearer token for the Chrome/Firefox extension. Only its SHA-256 hash is stored in SQLite.
            </p>
          </div>
          <div className="row">
            <button
              type="button"
              className="btn btn-primary"
              disabled={rotatingKey}
              onClick={handleGenerateOrRotate}
            >
              <RefreshCw size={15} />
              {syncKey ? 'Rotate API Key' : 'Generate API Key'}
            </button>
            {syncKey && (
              <button
                type="button"
                className="btn btn-danger"
                onClick={async () => {
                  await onRevokeSyncKey();
                  setRevealedKey(null);
                }}
              >
                <Trash2 size={15} /> Revoke
              </button>
            )}
          </div>
        </div>

        {revealedKey && (
          <div className="success-banner stack" style={{ gap: 8 }}>
            <strong>Copy your new Sync API Key now — it will not be shown again:</strong>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <code className="mono" style={{ wordBreak: 'break-all', fontSize: 13 }}>
                {revealedKey}
              </code>
              <button type="button" className="btn btn-sm" onClick={handleCopy}>
                <Copy size={13} /> {copied ? 'Copied!' : 'Copy Key'}
              </button>
            </div>
          </div>
        )}

        <div className="grid-2">
          <div className="assignment-card">
            <div className="assignment-body">
              <div className="stat-label">Active Sync Key</div>
              <div className="deadline-primary" style={{ marginTop: 4 }}>
                {syncKey ? (
                  <span className="mono">{syncKey.key_prefix}••••••••••••••••</span>
                ) : (
                  'No active key'
                )}
              </div>
              <div className="deadline-official">
                {syncKey
                  ? `Created ${formatDeadline(syncKey.created_at)}${
                      syncKey.last_used_at
                        ? ` · Last used ${formatDeadline(syncKey.last_used_at)}`
                        : ' · Never used yet'
                    }`
                  : 'Click "Generate API Key" to link the browser extension.'}
              </div>
            </div>
          </div>

          <div className="assignment-card">
            <div className="assignment-body">
              <div className="stat-label">Last Brightspace Sync</div>
              <div className="deadline-primary" style={{ marginTop: 4 }}>
                {lastSync ? formatDeadline(lastSync.synced_at) : 'No syncs recorded yet'}
              </div>
              <div className="deadline-official">
                {lastSync
                  ? `Created ${lastSync.created_count}, Updated ${lastSync.updated_count}, Skipped ${lastSync.skipped_count}`
                  : 'Endpoint: POST /api/sync/brightspace'}
              </div>
            </div>
          </div>
        </div>

        <div className="assignment-card">
          <div className="assignment-body">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div>
                <div className="stat-label">Companion Browser Extension (Chrome &amp; Firefox)</div>
                <div className="deadline-official" style={{ marginTop: 4 }}>
                  Server URL to paste in extension popup:{' '}
                  <code className="mono">{window.location.origin}</code>
                </div>
              </div>
              <a
                className="btn btn-sm"
                href="https://github.com/eereer/study_tracker_extension"
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={14} /> Download Extension Repo
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Semester & Goals Settings */}
      <div className="card stack">
        <div className="card-header" style={{ marginBottom: 4 }}>
          <div>
            <h2 className="card-title">Semester &amp; Target Configuration</h2>
            <p className="card-subtitle">
              Configure your Week-10 cutoff date and consistency / Pre-Med targets.
            </p>
          </div>
        </div>

        {settingsSavedMsg && <div className="success-banner">{settingsSavedMsg}</div>}

        <form onSubmit={handleSaveSettings} className="stack">
          <div className="grid-3">
            <div>
              <label className="field-label" htmlFor="set-sem-name">
                Semester Name
              </label>
              <input
                id="set-sem-name"
                className="input"
                value={semesterName}
                onChange={(e) => setSemesterName(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="field-label" htmlFor="set-start-date">
                Semester Start Date
              </label>
              <input
                id="set-start-date"
                type="date"
                className="input"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="field-label" htmlFor="set-cutoff-date">
                Week-10 Cutoff Date
              </label>
              <input
                id="set-cutoff-date"
                type="date"
                className="input"
                value={cutoffDate}
                onChange={(e) => setCutoffDate(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="grid-3">
            <div>
              <label className="field-label" htmlFor="set-lhc-target">
                LHC Hours Target
              </label>
              <input
                id="set-lhc-target"
                type="number"
                step="0.5"
                min="1"
                className="input"
                value={lhcTarget}
                onChange={(e) => setLhcTarget(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="field-label" htmlFor="set-rso-target">
                RSO Events / Month Target
              </label>
              <input
                id="set-rso-target"
                type="number"
                min="1"
                className="input"
                value={rsoTarget}
                onChange={(e) => setRsoTarget(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="field-label" htmlFor="set-consistency-target">
                Consistency Target (%)
              </label>
              <input
                id="set-consistency-target"
                type="number"
                min="10"
                max="100"
                className="input"
                value={consistencyTarget}
                onChange={(e) => setConsistencyTarget(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={savingSettings}>
              <Save size={15} /> {savingSettings ? 'Saving...' : 'Save Configuration'}
            </button>
          </div>
        </form>
      </div>

      {/* Account */}
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <h3 className="card-title">Signed-In Account</h3>
            <p className="card-subtitle">
              {user.display_name} (@{user.username}) · Session stored in SQLite cookie{' '}
              <code className="mono">semester_os_session</code>
            </p>
          </div>
          <button type="button" className="btn btn-danger" onClick={onLogout}>
            <LogOut size={15} /> Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}
