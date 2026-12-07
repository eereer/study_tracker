import { useCallback, useEffect, useState } from 'react';
import {
  CalendarClock,
  CheckSquare,
  ExternalLink,
  HeartPulse,
  LayoutDashboard,
  Lightbulb,
  ListTodo,
  Menu,
  Moon,
  Settings,
  ShieldAlert,
  Sun,
} from 'lucide-react';
import { AssignmentsView } from './components/AssignmentsView.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { BoundaryTimerView } from './components/BoundaryTimerView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { PreMedTrackerView } from './components/PreMedTrackerView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { SundayPreviewView } from './components/SundayPreviewView.tsx';
import { TangentDrawer } from './components/TangentDrawer.tsx';
import { TodosView } from './components/TodosView.tsx';
import { api } from './lib/api.ts';
import { loadPreferences, savePreferences, type StoredPreferences } from './lib/storage.ts';
import type {
  Assignment,
  ConsistencySummary,
  NavView,
  PreMedSummary,
  RevisionSession,
  SemesterSettings,
  SyncKeyMetadata,
  SyncLog,
  Tangent,
  TodoItem,
  User,
} from './types.ts';

const NAV_ITEMS: Array<{ id: NavView; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'assignments', label: '48h Buffer', icon: CheckSquare },
  { id: 'todos', label: 'To-Do List', icon: ListTodo },
  { id: 'sunday-preview', label: 'Sunday Preview', icon: CalendarClock },
  { id: 'boundary-timer', label: 'Boundary Timer', icon: ShieldAlert },
  { id: 'premed', label: 'Week-10 & Pre-Med', icon: HeartPulse },
  { id: 'settings', label: 'Settings & Sync', icon: Settings },
];

export function App() {
  const [prefs, setPrefs] = useState<StoredPreferences>(() => loadPreferences());
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [hasUsers, setHasUsers] = useState(true);
  const [registrationEnabled, setRegistrationEnabled] = useState(true);

  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [consistency, setConsistency] = useState<ConsistencySummary | null>(null);
  const [tangents, setTangents] = useState<Tangent[]>([]);
  const [revisionSessions, setRevisionSessions] = useState<RevisionSession[]>([]);
  const [premed, setPremed] = useState<PreMedSummary | null>(null);
  const [semesterSettings, setSemesterSettings] = useState<SemesterSettings | null>(null);
  const [syncKey, setSyncKey] = useState<SyncKeyMetadata | null>(null);
  const [lastSync, setLastSync] = useState<SyncLog | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', prefs.theme);
    savePreferences(prefs);
  }, [prefs]);

  const refreshData = useCallback(async () => {
    try {
      setGlobalError(null);
      const [
        assignmentsRes,
        todosRes,
        consistencyRes,
        tangentsRes,
        sessionsRes,
        premedRes,
        settingsRes,
        syncKeyRes,
        syncStatusRes,
      ] = await Promise.all([
        api.getAssignments(),
        api.getTodos(),
        api.getConsistency(6),
        api.getTangents(),
        api.getRevisionSessions(),
        api.getPreMedSummary(),
        api.getSemesterSettings(),
        api.getSyncKey(),
        api.getSyncStatus(),
      ]);

      setAssignments(assignmentsRes.assignments);
      setTodos(todosRes.todos);
      setConsistency(consistencyRes);
      setTangents(tangentsRes.tangents);
      setRevisionSessions(sessionsRes.sessions);
      setPremed(premedRes);
      setSemesterSettings(settingsRes.settings);
      setSyncKey(syncKeyRes.syncKey);
      setLastSync(syncStatusRes.lastSync);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Failed to load workspace data');
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const me = await api.getMe();
        if (!active) return;
        setUser(me.user);
        setHasUsers(me.hasUsers);
        setRegistrationEnabled(me.registrationEnabled);
      } finally {
        if (active) setAuthLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (user) {
      void refreshData();
    }
  }, [user, refreshData]);

  function updatePrefs(patch: Partial<StoredPreferences>) {
    setPrefs((prev) => ({ ...prev, ...patch }));
  }

  async function handleToggleAssignmentStatus(assignment: Assignment) {
    const nextStatus = assignment.status === 'completed' ? 'pending' : 'completed';
    await api.updateAssignment(assignment.id, { status: nextStatus });
    await refreshData();
  }

  if (authLoading) {
    return (
      <div className="auth-page">
        <div className="card auth-card">
          <p className="card-subtitle">Loading Semester OS...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        hasUsers={hasUsers}
        registrationEnabled={registrationEnabled}
        onAuthenticated={(loggedInUser) => {
          setUser(loggedInUser);
          setHasUsers(true);
        }}
      />
    );
  }

  const parkedTangentsCount = tangents.filter((t) => t.status === 'parked').length;
  const activeNavLabel =
    NAV_ITEMS.find((n) => n.id === prefs.activeView)?.label ?? 'Dashboard';

  return (
    <div className="app-shell">
      {mobileNavOpen && (
        <div
          className="drawer-backdrop"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside className={`sidebar ${mobileNavOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">SO</div>
          <div className="brand-text">
            <span className="brand-title">Semester OS</span>
            <span className="brand-sub">48h Buffer · Pre-Med</span>
          </div>
        </div>

        <nav className="nav-list" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${prefs.activeView === item.id ? 'active' : ''}`}
                onClick={() => {
                  updatePrefs({ activeView: item.id });
                  setMobileNavOpen(false);
                }}
              >
                <Icon size={17} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className="btn"
            onClick={() => updatePrefs({ tangentDrawerOpen: true })}
          >
            <Lightbulb size={16} color="var(--warning)" />
            <span>Tangent Lot</span>
            <span className="badge badge-warning">{parkedTangentsCount}</span>
          </button>
          <a
            className="btn btn-sm"
            href="https://github.com/eereer/study_tracker_extension"
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink size={14} />
            <span>Browser Extension</span>
          </a>
          <div className="card-subtitle" style={{ padding: '4px 6px' }}>
            Signed in as <strong>{user.display_name}</strong>
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="btn btn-icon mobile-menu-btn"
              aria-label="Open navigation"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu size={18} />
            </button>
            <h1 className="topbar-title">{activeNavLabel}</h1>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => updatePrefs({ tangentDrawerOpen: !prefs.tangentDrawerOpen })}
            >
              <Lightbulb size={15} color="var(--warning)" />
              Tangents ({parkedTangentsCount})
            </button>
            <button
              type="button"
              className="btn btn-icon btn-sm"
              aria-label="Toggle color theme"
              title={`Switch to ${prefs.theme === 'dark' ? 'light' : 'dark'} theme`}
              onClick={() =>
                updatePrefs({ theme: prefs.theme === 'dark' ? 'light' : 'dark' })
              }
            >
              {prefs.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </header>

        <main className="content-container">
          {globalError && <div className="error-banner">{globalError}</div>}

          {prefs.activeView === 'dashboard' && (
            <DashboardView
              assignments={assignments}
              todos={todos}
              consistency={consistency}
              premed={premed}
              onToggleStatus={handleToggleAssignmentStatus}
              onToggleTodo={async (todo) => {
                const next = todo.status === 'completed' ? 'pending' : 'completed';
                await api.updateTodo(todo.id, { status: next });
                await refreshData();
              }}
              onQuickAddTodo={async (title) => {
                await api.createTodo({ title });
                await refreshData();
              }}
              onNavigate={(view) => updatePrefs({ activeView: view })}
            />
          )}

          {prefs.activeView === 'todos' && (
            <TodosView
              todos={todos}
              onCreate={async (payload) => {
                await api.createTodo(payload);
                await refreshData();
              }}
              onToggleStatus={async (todo) => {
                const next = todo.status === 'completed' ? 'pending' : 'completed';
                await api.updateTodo(todo.id, { status: next });
                await refreshData();
              }}
              onUpdateNotes={async (id, notes) => {
                await api.updateTodo(id, { notes });
                await refreshData();
              }}
              onDelete={async (id) => {
                await api.deleteTodo(id);
                await refreshData();
              }}
              onClearCompleted={async () => {
                await api.clearCompletedTodos();
                await refreshData();
              }}
            />
          )}

          {prefs.activeView === 'assignments' && (
            <AssignmentsView
              assignments={assignments}
              onCreate={async (payload) => {
                await api.createAssignment(payload);
                await refreshData();
              }}
              onToggleStatus={handleToggleAssignmentStatus}
              onUpdateNotes={async (id, notes) => {
                await api.updateAssignment(id, { notes });
                await refreshData();
              }}
              onDelete={async (id) => {
                await api.deleteAssignment(id);
                await refreshData();
              }}
            />
          )}

          {prefs.activeView === 'sunday-preview' && (
            <SundayPreviewView
              assignments={assignments}
              windowDays={prefs.previewWindowDays}
              onWindowDaysChange={(days) => updatePrefs({ previewWindowDays: days })}
              onUpdatePreview={async (id, payload) => {
                await api.updateAssignment(id, payload);
                await refreshData();
              }}
              onCreateLectureTopic={async (payload) => {
                await api.createAssignment(payload);
                await refreshData();
              }}
            />
          )}

          {prefs.activeView === 'boundary-timer' && (
            <BoundaryTimerView
              assignments={assignments}
              sessions={revisionSessions}
              defaultMinutes={prefs.timerPresetMinutes}
              onDefaultMinutesChange={(minutes) =>
                updatePrefs({ timerPresetMinutes: minutes })
              }
              onLogSession={async (payload) => {
                await api.createRevisionSession(payload);
                await refreshData();
              }}
            />
          )}

          {prefs.activeView === 'premed' && (
            <PreMedTrackerView
              summary={premed}
              onAddLhcHours={async (payload) => {
                await api.addLhcHours(payload);
                await refreshData();
              }}
              onDeleteLhcHours={async (id) => {
                await api.deleteLhcHours(id);
                await refreshData();
              }}
              onAddRsoEvent={async (payload) => {
                await api.addRsoEvent(payload);
                await refreshData();
              }}
              onDeleteRsoEvent={async (id) => {
                await api.deleteRsoEvent(id);
                await refreshData();
              }}
              onSaveResumeReview={async (payload) => {
                await api.updateResumeReview(payload);
                await refreshData();
              }}
              onAddAdvisingQuestion={async (payload) => {
                await api.addAdvisingQuestion(payload);
                await refreshData();
              }}
              onUpdateAdvisingQuestion={async (id, payload) => {
                await api.updateAdvisingQuestion(id, payload);
                await refreshData();
              }}
              onDeleteAdvisingQuestion={async (id) => {
                await api.deleteAdvisingQuestion(id);
                await refreshData();
              }}
              onNavigate={(view) => updatePrefs({ activeView: view })}
            />
          )}

          {prefs.activeView === 'settings' && (
            <SettingsView
              user={user}
              settings={semesterSettings}
              syncKey={syncKey}
              lastSync={lastSync}
              onSaveSettings={async (payload) => {
                await api.updateSemesterSettings(payload);
                await refreshData();
              }}
              onGenerateSyncKey={async () => {
                const res = await api.generateSyncKey();
                await refreshData();
                return res.apiKey;
              }}
              onRevokeSyncKey={async () => {
                await api.revokeSyncKey();
                await refreshData();
              }}
              onLogout={async () => {
                await api.logout();
                setUser(null);
              }}
            />
          )}
        </main>

        <footer className="app-footer">
          <span>Semester OS · 48-Hour Buffer &amp; Pre-Med Tracker</span>
          <a
            className="footer-link"
            href="https://github.com/eereer/study_tracker_extension"
            target="_blank"
            rel="noreferrer"
          >
            Brightspace Browser Extension (Chrome &amp; Firefox)
            <ExternalLink size={13} />
          </a>
        </footer>
      </div>

      <TangentDrawer
        open={prefs.tangentDrawerOpen}
        tangents={tangents}
        onClose={() => updatePrefs({ tangentDrawerOpen: false })}
        onCreate={async (payload) => {
          await api.createTangent(payload);
          await refreshData();
        }}
        onToggleStatus={async (tangent) => {
          const next = tangent.status === 'parked' ? 'reviewed' : 'parked';
          await api.updateTangent(tangent.id, { status: next });
          await refreshData();
        }}
        onDelete={async (id) => {
          await api.deleteTangent(id);
          await refreshData();
        }}
      />
    </div>
  );
}
