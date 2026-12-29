import { AccentColor } from '../types';

export type WarmAccentKey = 'indigo' | 'emerald' | 'mocha';

/**
 * Legacy compatibility layer backed by firestore.rules 7-color enum whitelist.
 * We intentionally keep DB keys ('indigo', 'emerald', 'mocha') untouched so
 * zero firestore.rules edits or database migrations are required:
 * - 'indigo'  -> Terracotta (陶土橘, default; also catches legacy ocean/sunset/cyber/rose)
 * - 'emerald' -> Sage (鼠尾草綠)
 * - 'mocha'   -> Walnut Ink (胡桃墨色)
 */
export function resolveWarmAccent(raw?: AccentColor | string): WarmAccentKey {
  if (raw === 'mocha') return 'mocha';
  if (raw === 'emerald') return 'emerald';
  return 'indigo';
}

export interface WarmAccentMeta {
  key: WarmAccentKey;
  labelZh: string;
  labelEn: string;
  swatchLight: string;
  swatchDark: string;
  contrastLight: string;
  contrastDark: string;
}

export const WARM_ACCENTS: WarmAccentMeta[] = [
  {
    key: 'indigo',
    labelZh: '陶土橘',
    labelEn: 'Terracotta',
    swatchLight: '#B45630',
    swatchDark: '#D97E56',
    contrastLight: '#FFFBF5',
    contrastDark: '#1D140F'
  },
  {
    key: 'emerald',
    labelZh: '鼠尾草綠',
    labelEn: 'Sage',
    swatchLight: '#4E7857',
    swatchDark: '#8BB591',
    contrastLight: '#FFFBF5',
    contrastDark: '#141C16'
  },
  {
    key: 'mocha',
    labelZh: '胡桃墨色',
    labelEn: 'Walnut Ink',
    swatchLight: '#4A3B31',
    swatchDark: '#D8CBB8',
    contrastLight: '#FFFBF5',
    contrastDark: '#1D1814'
  }
];

// Backward-compatible aliases (kept for existing tests & imports)
export type NotionAccentKey = WarmAccentKey;
export type NotionAccentMeta = WarmAccentMeta;
export const resolveNotionAccent = resolveWarmAccent;
export const NOTION_ACCENTS = WARM_ACCENTS;
