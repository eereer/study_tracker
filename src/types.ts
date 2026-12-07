export type ThemeMode = 'light' | 'dark';

export type NavView =
  | 'dashboard'
  | 'assignments'
  | 'todos'
  | 'sunday-preview'
  | 'boundary-timer'
  | 'premed'
  | 'settings';

export interface User {
  id: number;
  username: string;
  display_name: string;
  created_at: string;
}

export interface AuthMeResponse {
  user: User | null;
  hasUsers: boolean;
  registrationEnabled: boolean;
}

export type AssignmentItemType = 'assignment' | 'quiz' | 'content' | 'lecture';
export type AssignmentStatus = 'pending' | 'completed';
export type AssignmentSource = 'brightspace' | 'manual';

export interface Assignment {
  id: number;
  user_id: number;
  uid: string;
  title: string;
  course_name: string;
  item_type: AssignmentItemType;
  official_due_date: string;
  personal_due_date: string;
  status: AssignmentStatus;
  completed_at: string | null;
  source: AssignmentSource;
  notes: string;
  pre_lecture_notes: string;
  preview_completed: number;
  preview_completed_at: string | null;
  url: string | null;
  created_at: string;
  updated_at: string;
}

export interface WeeklyConsistencyBucket {
  weekStart: string;
  weekEnd: string;
  label: string;
  assignmentsTotal: number;
  assignmentsOnTime: number;
  assignmentsPct: number | null;
  previewsTotal: number;
  previewsCompleted: number;
  previewsPct: number | null;
  combinedTotal: number;
  combinedCompleted: number;
  combinedPct: number | null;
}

export interface ConsistencySummary {
  targetPct: number;
  currentWeek: WeeklyConsistencyBucket;
  weeks: WeeklyConsistencyBucket[];
}

export interface Tangent {
  id: number;
  user_id: number;
  content: string;
  category: string;
  status: 'parked' | 'reviewed';
  created_at: string;
  reviewed_at: string | null;
}

export interface RevisionSession {
  id: number;
  user_id: number;
  assignment_id: number | null;
  assignment_title: string | null;
  label: string;
  duration_minutes: number;
  completed_boundary: number;
  created_at: string;
}

export interface SemesterSettings {
  user_id: number;
  semester_name: string;
  semester_start_date: string;
  week10_cutoff_date: string;
  lhc_target_hours: number;
  rso_monthly_target: number;
  consistency_target: number;
  resume_review_status: 'not_started' | 'scheduled' | 'completed';
  resume_review_date: string | null;
  resume_review_notes: string;
  updated_at: string;
}

export interface LhcHoursEntry {
  id: number;
  entry_date: string;
  hours: number;
  activity: string;
  notes: string;
  created_at: string;
}

export interface RsoEvent {
  id: number;
  title: string;
  organization: string;
  event_date: string;
  notes: string;
  created_at: string;
}

export interface AdvisingQuestion {
  id: number;
  question: string;
  category: string;
  status: 'open' | 'asked' | 'resolved';
  answer_notes: string;
  meeting_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface PreMedSummary {
  settings: SemesterSettings;
  countdown: {
    currentWeek: number;
    totalWeeks: number;
    daysElapsed: number;
    daysRemaining: number;
    isPastCutoff: boolean;
    progressPct: number;
  };
  lhc: {
    totalHours: number;
    targetHours: number;
    remainingHours: number;
    actualWeeklyPace: number;
    requiredWeeklyPace: number;
    targetWeeklyPaceRange: string;
    onTrack: boolean;
    entries: LhcHoursEntry[];
  };
  rso: {
    monthlyTarget: number;
    currentMonth: string;
    currentMonthCount: number;
    months: Array<{
      month: string;
      count: number;
      target: number;
      met: boolean;
    }>;
    events: RsoEvent[];
  };
  resumeReview: {
    status: 'not_started' | 'scheduled' | 'completed';
    date: string | null;
    notes: string;
  };
  advisingQuestions: AdvisingQuestion[];
}

export interface SyncKeyMetadata {
  key_prefix: string;
  created_at: string;
  last_used_at: string | null;
}

export interface SyncLog {
  source: string;
  created_count: number;
  updated_count: number;
  skipped_count: number;
  synced_at: string;
}

export type TodoPriority = 'low' | 'medium' | 'high';
export type TodoStatus = 'pending' | 'completed';

export interface TodoItem {
  id: number;
  user_id: number;
  title: string;
  notes: string;
  category: string;
  priority: TodoPriority;
  due_date: string | null;
  status: TodoStatus;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}
