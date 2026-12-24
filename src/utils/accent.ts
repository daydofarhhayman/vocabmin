import { AccentColor } from '../types';

export type NotionAccentKey = 'indigo' | 'mocha' | 'emerald';

/**
 * Maps any legacy AccentColor stored in Firestore (7-value enum whitelist)
 * to one of the 3 restrained Notion accents WITHOUT writing invalid values.
 * - 'indigo'  -> Notion Classic Blue (default)
 * - 'mocha'   -> Warm Graphite Ink
 * - 'emerald' -> Restrained Sage
 */
export function resolveNotionAccent(raw?: AccentColor | string): NotionAccentKey {
  if (raw === 'mocha') return 'mocha';
  if (raw === 'emerald') return 'emerald';
  return 'indigo';
}

export interface NotionAccentMeta {
  key: NotionAccentKey;
  labelZh: string;
  labelEn: string;
  swatchLight: string;
  swatchDark: string;
}

export const NOTION_ACCENTS: NotionAccentMeta[] = [
  {
    key: 'indigo',
    labelZh: 'Notion 藍',
    labelEn: 'Notion Blue',
    swatchLight: '#2383e2',
    swatchDark: '#529cca'
  },
  {
    key: 'mocha',
    labelZh: '極簡暖墨',
    labelEn: 'Graphite',
    swatchLight: '#37352f',
    swatchDark: '#d4d4d0'
  },
  {
    key: 'emerald',
    labelZh: '鼠尾草綠',
    labelEn: 'Sage',
    swatchLight: '#2b7a5b',
    swatchDark: '#52b788'
  }
];
