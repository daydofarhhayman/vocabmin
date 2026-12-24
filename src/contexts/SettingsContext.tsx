import React, { createContext, useContext } from 'react';
import { AppSettings, ReaderSettings } from '../types';
import { HomeConfig } from '../utils/homeConfig';

export interface SettingsContextValue {
  settings: AppSettings;
  homeConfig: HomeConfig;
  readerSettings: ReaderSettings;
  updateSettings: (patch: Partial<AppSettings>) => void;
  updateHomeConfig: (next: HomeConfig) => void;
  updateReaderSettings: (patch: Partial<ReaderSettings>) => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export const SettingsProvider: React.FC<{
  value: SettingsContextValue;
  children: React.ReactNode;
}> = ({ value, children }) => (
  <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
);

export function useSettings(): SettingsContextValue | null {
  return useContext(SettingsContext);
}

/**
 * Firestore-safe settings payload builder (mirrors firestore.rules data/settings hasOnly whitelist).
 * Strips local-only API keys and guarantees enum fields stay within allowed values.
 */
export const ALLOWED_ACCENT_COLORS = new Set([
  'indigo', 'ocean', 'emerald', 'sunset', 'cyber', 'mocha', 'rose'
]);
export const ALLOWED_THEME_STYLES = new Set(['glass', 'simple']);
export const ALLOWED_FONT_SIZES = new Set(['normal', 'medium', 'large']);
export const ALLOWED_LIST_VIEW_MODES = new Set(['grid', 'list']);
export const ALLOWED_SETTINGS_KEYS = new Set([
  'darkMode',
  'lang',
  'themeStyle',
  'listViewMode',
  'basicMode',
  'reviewLimit',
  'showTimerInReview',
  'showFeedbackInReview',
  'cambridgeLang',
  'autoAILookup',
  'accentColor',
  'fontSize',
  'appNickname',
  'customCategories',
  'speechRate',
  'voiceURI',
  'mergeReview',
  'autoPlayAudio',
  'srsDecayEnabled'
]);

export function sanitizeSettingsForCloud(settings: AppSettings): Record<string, any> {
  const out: Record<string, any> = {};
  for (const key of ALLOWED_SETTINGS_KEYS) {
    const val = (settings as any)[key];
    if (val === undefined) continue;
    if (key === 'accentColor' && !ALLOWED_ACCENT_COLORS.has(val)) {
      out[key] = 'indigo';
      continue;
    }
    if (key === 'themeStyle' && !ALLOWED_THEME_STYLES.has(val)) {
      out[key] = 'simple';
      continue;
    }
    if (key === 'fontSize' && !ALLOWED_FONT_SIZES.has(val)) {
      out[key] = 'normal';
      continue;
    }
    if (key === 'listViewMode' && !ALLOWED_LIST_VIEW_MODES.has(val)) {
      out[key] = 'grid';
      continue;
    }
    out[key] = val;
  }
  return out;
}
