const HOURS_48_MS = 48 * 60 * 60 * 1000;

export function formatDeadline(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function formatDateOnly(isoOrYmd: string): string {
  const normalized = isoOrYmd.length === 10 ? `${isoOrYmd}T12:00:00Z` : isoOrYmd;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return isoOrYmd;
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

export function formatRelativeBuffer(personalIso: string): {
  label: string;
  urgency: 'overdue' | 'urgent' | 'soon' | 'comfortable';
} {
  const targetMs = Date.parse(personalIso);
  if (Number.isNaN(targetMs)) {
    return { label: 'Unknown', urgency: 'comfortable' };
  }
  const diffMs = targetMs - Date.now();
  const absHours = Math.abs(diffMs) / (60 * 60 * 1000);

  if (diffMs < 0) {
    if (absHours < 24) {
      return { label: `${Math.max(1, Math.round(absHours))}h past personal target`, urgency: 'overdue' };
    }
    return { label: `${Math.round(absHours / 24)}d past personal target`, urgency: 'overdue' };
  }

  if (absHours < 24) {
    return { label: `In ${Math.max(1, Math.round(absHours))}h`, urgency: 'urgent' };
  }
  if (absHours < 72) {
    return { label: `In ${Math.round(absHours / 24)}d`, urgency: 'soon' };
  }
  return { label: `In ${Math.round(absHours / 24)}d`, urgency: 'comfortable' };
}

export function previewPersonalFromLocalInput(localDateTimeValue: string): string | null {
  if (!localDateTimeValue) return null;
  const parsed = new Date(localDateTimeValue);
  if (Number.isNaN(parsed.getTime())) return null;
  const personal = new Date(parsed.getTime() - HOURS_48_MS);
  return formatDeadline(personal.toISOString());
}

export function localInputToIso(localDateTimeValue: string): string {
  const parsed = new Date(localDateTimeValue);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error('Invalid date/time');
  }
  return parsed.toISOString();
}

export function todayYmd(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
