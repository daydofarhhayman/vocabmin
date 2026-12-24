export interface DeviceUiPrefs {
  lang: 'zh' | 'en';
  darkMode: boolean;
  hasExplicitLang?: boolean;
  hasExplicitDarkMode?: boolean;
}

export const DEVICE_UI_PREFS_KEY = 'vocabmin_ui_prefs_v1';

export function detectBrowserLang(): 'zh' | 'en' {
  if (typeof navigator === 'undefined') return 'zh';
  const nav = (navigator.language || (navigator as any).userLanguage || '').toLowerCase();
  if (nav.startsWith('zh')) return 'zh';
  if (nav) return 'en';
  return 'zh';
}

export function loadDeviceUiPrefs(): DeviceUiPrefs {
  const fallback: DeviceUiPrefs = {
    lang: detectBrowserLang(),
    darkMode: false,
    hasExplicitLang: false,
    hasExplicitDarkMode: false
  };
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(DEVICE_UI_PREFS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return {
      lang: parsed?.lang === 'en' ? 'en' : parsed?.lang === 'zh' ? 'zh' : fallback.lang,
      darkMode: typeof parsed?.darkMode === 'boolean' ? parsed.darkMode : fallback.darkMode,
      hasExplicitLang: Boolean(parsed?.hasExplicitLang),
      hasExplicitDarkMode: Boolean(parsed?.hasExplicitDarkMode)
    };
  } catch {
    return fallback;
  }
}

export function saveDeviceUiPrefs(patch: Partial<DeviceUiPrefs>): DeviceUiPrefs {
  const prev = loadDeviceUiPrefs();
  const next: DeviceUiPrefs = { ...prev, ...patch };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DEVICE_UI_PREFS_KEY, JSON.stringify(next));
    }
  } catch {}
  return next;
}
