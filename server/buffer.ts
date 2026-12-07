export const HOURS_48_MS = 48 * 60 * 60 * 1000;

export function calculatePersonalDueDate(officialDueDateIso: string): string {
  const parsed = new Date(officialDueDateIso);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid official_due_date: ${officialDueDateIso}`);
  }
  return new Date(parsed.getTime() - HOURS_48_MS).toISOString();
}

export function normalizeIsoDate(input: string): string {
  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid ISO date: ${input}`);
  }
  return parsed.toISOString();
}

export function getWeekStartUtc(date: Date): Date {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0, 0));
  const day = d.getUTCDay(); // 0 = Sunday
  d.setUTCDate(d.getUTCDate() - day);
  return d;
}

export interface ConsistencyAssignmentInput {
  item_type: string;
  personal_due_date: string;
  status: string;
  completed_at: string | null;
  preview_completed: number;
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

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatWeekLabel(weekStart: Date): string {
  return `${MONTH_NAMES[weekStart.getUTCMonth()]} ${weekStart.getUTCDate()}`;
}

export function computeWeeklyConsistency(
  assignments: ConsistencyAssignmentInput[],
  weeksBack = 6,
  now = new Date(),
  targetPct = 80
): ConsistencySummary {
  const currentStart = getWeekStartUtc(now);
  const weekStarts: Date[] = [];

  for (let i = weeksBack - 1; i >= 0; i--) {
    const start = new Date(currentStart.getTime() - i * 7 * 24 * 60 * 60 * 1000);
    weekStarts.push(start);
  }

  const weeks: WeeklyConsistencyBucket[] = weekStarts.map((start) => {
    const end = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
    const startMs = start.getTime();
    const endMs = end.getTime();

    let assignmentsTotal = 0;
    let assignmentsOnTime = 0;
    let previewsTotal = 0;
    let previewsCompleted = 0;

    for (const item of assignments) {
      const dueMs = Date.parse(item.personal_due_date);
      if (Number.isNaN(dueMs) || dueMs < startMs || dueMs >= endMs) {
        continue;
      }

      previewsTotal += 1;
      if (item.preview_completed === 1) {
        previewsCompleted += 1;
      }

      if (item.item_type !== 'lecture') {
        assignmentsTotal += 1;
        if (item.status === 'completed' && item.completed_at) {
          const completedMs = Date.parse(item.completed_at);
          if (!Number.isNaN(completedMs) && completedMs <= dueMs) {
            assignmentsOnTime += 1;
          }
        }
      }
    }

    const assignmentsPct =
      assignmentsTotal > 0 ? Math.round((assignmentsOnTime / assignmentsTotal) * 100) : null;
    const previewsPct =
      previewsTotal > 0 ? Math.round((previewsCompleted / previewsTotal) * 100) : null;
    const combinedTotal = assignmentsTotal + previewsTotal;
    const combinedCompleted = assignmentsOnTime + previewsCompleted;
    const combinedPct =
      combinedTotal > 0 ? Math.round((combinedCompleted / combinedTotal) * 100) : null;

    return {
      weekStart: start.toISOString(),
      weekEnd: end.toISOString(),
      label: formatWeekLabel(start),
      assignmentsTotal,
      assignmentsOnTime,
      assignmentsPct,
      previewsTotal,
      previewsCompleted,
      previewsPct,
      combinedTotal,
      combinedCompleted,
      combinedPct,
    };
  });

  const currentWeek = weeks[weeks.length - 1];
  return {
    targetPct,
    currentWeek,
    weeks,
  };
}
