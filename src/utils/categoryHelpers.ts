import { Word } from '../types';

export const MAX_CUSTOM_CATEGORIES = 50;
export const MAX_CATEGORY_NAME_LEN = 50;
export const RESERVED_CATEGORY_NAMES = new Set(['未分類', '全部', 'all', 'uncategorized', '__starred__', '__all__', '__uncategorized__']);

export function normalizeCategoryName(raw?: string): string {
  return (raw || '').trim();
}

export function isReservedCategoryName(raw: string): boolean {
  const clean = normalizeCategoryName(raw);
  return RESERVED_CATEGORY_NAMES.has(clean) || RESERVED_CATEGORY_NAMES.has(clean.toLowerCase());
}

/**
 * Deterministic root-name hash mapping to 8 restrained Notion-style tag palettes.
 * Cross-device consistent, zero storage required!
 * Example: "The Bear/S1" and "The Bear/S2" share root "The Bear" -> same muted color family.
 */
export interface NotionTagColor {
  dot: string;
  bgClass: string;
  textClass: string;
}

const NOTION_TAG_PALETTE: NotionTagColor[] = [
  { dot: '#6f6e6a', bgClass: 'bg-surface-subtle', textClass: 'text-ink-secondary' },
  { dot: '#2383e2', bgClass: 'bg-accent-soft', textClass: 'text-accent-text' },
  { dot: '#2b7a5b', bgClass: 'bg-success-soft', textClass: 'text-success' },
  { dot: '#9a5b13', bgClass: 'bg-warn-soft', textClass: 'text-warn' },
  { dot: '#c43d3d', bgClass: 'bg-danger-soft', textClass: 'text-danger' },
  { dot: '#5b4bb7', bgClass: 'bg-info-soft', textClass: 'text-info' },
  { dot: '#3a7c8c', bgClass: 'bg-[#eaf3f6] dark:bg-[#1e3136]', textClass: 'text-[#285f6d] dark:text-[#7ac0d1]' },
  { dot: '#8c536e', bgClass: 'bg-[#f6edf2] dark:bg-[#33222b]', textClass: 'text-[#6e3a54] dark:text-[#d597b6]' }
];

export function getCategoryRoot(name: string): string {
  const idx = name.indexOf('/');
  return (idx >= 0 ? name.slice(0, idx) : name).trim();
}

export function getCategoryColor(name: string): NotionTagColor {
  const root = getCategoryRoot(name).toLowerCase();
  let hash = 0;
  for (let i = 0; i < root.length; i++) {
    hash = ((hash << 5) - hash + root.charCodeAt(i)) | 0;
  }
  return NOTION_TAG_PALETTE[Math.abs(hash) % NOTION_TAG_PALETTE.length];
}

export interface CategoryMeta {
  name: string;
  root: string;
  label: string; // sub-label after '/' if nested
  count: number; // unique terms count
  dueCount: number; // unique due terms count
  lastTimestamp: number;
}

/**
 * Computes unique-term counts, due counts, and MRU timestamp per category.
 * Newly created 0-word categories float near top so users see them right away.
 */
export function buildCategoryMetas(
  categories: string[],
  words: Word[],
  now: number = Date.now()
): { metas: CategoryMeta[]; uncategorizedCount: number; uncategorizedDue: number; starredCount: number; totalUnique: number } {
  const termMap = new Map<string, { cat?: string; due: boolean; starred: boolean; maxTs: number }>();

  words.forEach((w) => {
    const key = (w.term || '').trim().toLowerCase();
    if (!key) return;
    const rawCat = (w.category || '').trim();
    const validCat = rawCat && rawCat !== '未分類' && rawCat.toLowerCase() !== 'uncategorized' ? rawCat : undefined;
    const isDue = (w.nextReview || 0) <= now;
    const ts = w.timestamp || 0;

    const existing = termMap.get(key);
    if (!existing) {
      termMap.set(key, { cat: validCat, due: isDue, starred: Boolean(w.isStarred), maxTs: ts });
    } else {
      if (!existing.cat && validCat) existing.cat = validCat;
      if (isDue) existing.due = true;
      if (w.isStarred) existing.starred = true;
      if (ts > existing.maxTs) existing.maxTs = ts;
    }
  });

  const countMap = new Map<string, { count: number; due: number; lastTs: number }>();
  let uncategorizedCount = 0;
  let uncategorizedDue = 0;
  let starredCount = 0;

  termMap.forEach((info) => {
    if (info.starred) starredCount++;
    if (!info.cat) {
      uncategorizedCount++;
      if (info.due) uncategorizedDue++;
      return;
    }
    const prev = countMap.get(info.cat) || { count: 0, due: 0, lastTs: 0 };
    prev.count += 1;
    if (info.due) prev.due += 1;
    if (info.maxTs > prev.lastTs) prev.lastTs = info.maxTs;
    countMap.set(info.cat, prev);
  });

  const allNames = new Set<string>();
  categories.forEach((c) => {
    const clean = c.trim();
    if (clean && clean !== '未分類') allNames.add(clean);
  });
  countMap.forEach((_, name) => allNames.add(name));

  const metas: CategoryMeta[] = Array.from(allNames).map((name) => {
    const stat = countMap.get(name) || { count: 0, due: 0, lastTs: 0 };
    const slashIdx = name.indexOf('/');
    const root = slashIdx >= 0 ? name.slice(0, slashIdx).trim() : name;
    const label = slashIdx >= 0 ? name.slice(slashIdx + 1).trim() || name : name;
    return {
      name,
      root,
      label,
      count: stat.count,
      dueCount: stat.due,
      lastTimestamp: stat.lastTs
    };
  });

  // Sort: MRU active categories by latest timestamp desc, then brand-new 0-word categories
  metas.sort((a, b) => {
    if (a.lastTimestamp !== b.lastTimestamp) return b.lastTimestamp - a.lastTimestamp;
    return a.name.localeCompare(b.name);
  });

  return {
    metas,
    uncategorizedCount,
    uncategorizedDue,
    starredCount,
    totalUnique: termMap.size
  };
}

/**
 * User-scoped localStorage keys (all end with _${uid} so clearUserDataForUid cleans them automatically on logout!)
 */
function scopedKey(base: string, uid?: string): string {
  return uid ? `${base}_${uid}` : `${base}_guest`;
}

export function loadLastCategory(uid?: string): string {
  try {
    if (typeof localStorage === 'undefined') return '未分類';
    return localStorage.getItem(scopedKey('vocabmin_last_cat', uid)) || '未分類';
  } catch {
    return '未分類';
  }
}

export function saveLastCategory(category: string, uid?: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const clean = (category || '').trim() || '未分類';
    localStorage.setItem(scopedKey('vocabmin_last_cat', uid), clean);
  } catch {}
}

export function loadBatchDraft(uid?: string): string {
  try {
    if (typeof localStorage === 'undefined') return '';
    return localStorage.getItem(scopedKey('vocabmin_batch_draft', uid)) || '';
  } catch {
    return '';
  }
}

export function saveBatchDraft(text: string, uid?: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const key = scopedKey('vocabmin_batch_draft', uid);
    if (!text) localStorage.removeItem(key);
    else localStorage.setItem(key, text);
  } catch {}
}

export function clearUserUiEphemeral(uid?: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(scopedKey('vocabmin_last_cat', uid));
    localStorage.removeItem(scopedKey('vocabmin_batch_draft', uid));
  } catch {}
}

/**
 * Safe Merge Category orchestration:
 * Always transfers words to target BEFORE deleting source category so an interrupted write never loses words.
 */
export async function executeSafeCategoryMerge(params: {
  sourceCategory: string;
  targetCategory: string;
  words: Word[];
  onBatchUpdateTermsCategory: (terms: string[], newCategory?: string) => unknown;
  onDeleteCategory: (categoryName: string, opts?: { silent?: boolean }) => unknown;
}): Promise<{ movedTerms: string[] }> {
  const source = params.sourceCategory.trim();
  const target = params.targetCategory.trim();
  if (!source || !target || source === target) {
    return { movedTerms: [] };
  }

  const termSet = new Set<string>();
  params.words.forEach((w) => {
    if ((w.category || '').trim() === source && w.term?.trim()) {
      termSet.add(w.term.trim());
    }
  });
  const movedTerms = Array.from(termSet);

  if (movedTerms.length > 0) {
    await Promise.resolve(params.onBatchUpdateTermsCategory(movedTerms, target));
  }
  await Promise.resolve(params.onDeleteCategory(source, { silent: true }));
  return { movedTerms };
}

/**
 * Relaxed TV-show batch line parser:
 * Supports "call it a day", "cut someone some slack - go easy", "24/7", "what's up?"
 */
export interface ParsedDraftLine {
  term: string;
  note?: string;
}

export function parseTvDraftLines(rawText: string): ParsedDraftLine[] {
  const lines = rawText.split(/\r?\n/);
  const seen = new Set<string>();
  const results: ParsedDraftLine[] = [];

  for (const rawLine of lines) {
    const cleaned = rawLine.trim().replace(/^(?:[•*–—\-]\s+|\d+[.)]\s+)/, '').trim();
    if (!cleaned) continue;

    // Split optional inline quote/note with " - ", " — ", or tab
    let termPart = cleaned;
    let notePart: string | undefined;
    const dashMatch = cleaned.match(/^(.+?)\s+(?:[-–—|])\s+(.+)$/);
    if (dashMatch && /[a-zA-Z]/.test(dashMatch[1])) {
      termPart = dashMatch[1].trim();
      notePart = dashMatch[2].trim();
    } else if (cleaned.includes('\t')) {
      const [first, ...rest] = cleaned.split('\t');
      termPart = first.trim();
      notePart = rest.join(' ').trim() || undefined;
    }

    // Strip wrapping quotes
    termPart = termPart.replace(/^["'「『]+|["'」』]+$/g, '').trim();
    // Accept English words/phrases including digits, apostrophes, hyphens, slashes, ?, !
    if (!termPart || termPart.length > 80) continue;
    if (!/[a-zA-Z]/.test(termPart)) continue;
    // Skip lines that are mostly Chinese (unless separated by dash above)
    const zhCount = (termPart.match(/[\u4e00-\u9fa5]/g) || []).length;
    if (zhCount > 0 && !notePart) continue;

    const dedupeKey = termPart.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    results.push({ term: termPart, note: notePart });
  }

  return results;
}
