import type { NavView, ThemeMode } from '../types.ts';

export const LOCAL_STORAGE_KEY = 'semester-os:v1';

export interface StoredPreferences {
  theme: ThemeMode;
  activeView: NavView;
  tangentDrawerOpen: boolean;
  previewWindowDays: 7 | 10;
  timerPresetMinutes: number;
}

const DEFAULT_PREFERENCES: StoredPreferences = {
  theme: 'dark',
  activeView: 'dashboard',
  tangentDrawerOpen: false,
  previewWindowDays: 7,
  timerPresetMinutes: 25,
};

export function loadPreferences(): StoredPreferences {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<StoredPreferences>;
    return {
      theme: parsed.theme === 'light' || parsed.theme === 'dark' ? parsed.theme : DEFAULT_PREFERENCES.theme,
      activeView: parsed.activeView ?? DEFAULT_PREFERENCES.activeView,
      tangentDrawerOpen: Boolean(parsed.tangentDrawerOpen),
      previewWindowDays: parsed.previewWindowDays === 10 ? 10 : 7,
      timerPresetMinutes:
        typeof parsed.timerPresetMinutes === 'number' && parsed.timerPresetMinutes > 0
          ? parsed.timerPresetMinutes
          : DEFAULT_PREFERENCES.timerPresetMinutes,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: StoredPreferences): void {
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}
