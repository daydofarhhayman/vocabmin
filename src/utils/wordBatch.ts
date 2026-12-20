import { DailyStats, POS, Word } from '../types';
import { normalizePos } from './pos';
import { isSameMeaning } from './meaningDedupe';

export interface ParsedWordItem {
  term: string;
  pos: POS;
  def: string;
  defEn?: string;
  phonetic?: string;
  ex?: string;
  category?: string;
  isStarred?: boolean;
  level?: number;
  interval?: number;
  easeFactor?: number;
  timestamp?: number;
  lastReview?: number;
  nextReview?: number;
  selected: boolean;
  alreadyExists: boolean;
  isInvalid?: boolean;
  statusNote?: string;
  suggestions?: string[];
}

export const MAX_FIRESTORE_TIMESTAMP_MS = 100000000000000;

/**
 * Validates Firestore document ID constraints (M-A7):
 * - Non-empty string, <= 200 UTF-8/char length (matching firestore.rules)
 * - No forward slash `/`, not `.` or `..`, not reserved `/^__.*__$/`
 * - No ASCII control characters (0x00..0x1f, 0x7f)
 */
export function isValidFirestoreDocId(id: unknown): id is string {
  if (typeof id !== 'string') return false;
  const trimmed = id.trim();
  if (!trimmed || trimmed.length > 200) return false;
  if (trimmed === '.' || trimmed === '..') return false;
  if (trimmed.includes('/')) return false;
  if (/^__.*__$/.test(trimmed)) return false;
  if (/[\x00-\x1f\x7f]/.test(trimmed)) return false;
  return true;
}

export const normalizeWordCategory = (cat?: string): string | undefined => {
  const clean = (cat || '').trim();
  if (!clean || clean === '未分類' || clean.toLowerCase() === 'uncategorized') {
    return undefined;
  }
  return clean;
};

export function parseFiniteNumber(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') {
    return undefined;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : undefined;
}

export function clampSrsFields(
  item: Partial<Word>,
  now: number = Date.now()
): {
  level: number;
  interval: number;
  easeFactor: number;
  timestamp: number;
  lastReview: number;
  nextReview: number;
} {
  const rawLevel = parseFiniteNumber(item.level);
  const level = rawLevel !== undefined ? Math.min(3, Math.max(0, Math.round(rawLevel))) : 0;

  const rawInterval = parseFiniteNumber(item.interval);
  const interval = rawInterval !== undefined && rawInterval >= 1
    ? Math.min(100000, Math.round(rawInterval))
    : 1;

  const rawEase = parseFiniteNumber(item.easeFactor);
  const easeFactor = rawEase !== undefined && rawEase > 0
    ? parseFloat(Math.min(5.0, Math.max(1.3, rawEase)).toFixed(2))
    : 2.5;

  const rawTs = parseFiniteNumber(item.timestamp);
  const timestamp = rawTs !== undefined && rawTs > 0 && rawTs <= MAX_FIRESTORE_TIMESTAMP_MS
    ? rawTs
    : now;

  const rawLastReview = parseFiniteNumber(item.lastReview);
  const lastReview = rawLastReview !== undefined && rawLastReview >= 0 && rawLastReview <= MAX_FIRESTORE_TIMESTAMP_MS
    ? rawLastReview
    : now;

  const rawNextReview = parseFiniteNumber(item.nextReview);
  const nextReview = rawNextReview !== undefined && rawNextReview > 0 && rawNextReview <= MAX_FIRESTORE_TIMESTAMP_MS
    ? rawNextReview
    : now + interval * 86400000;

  return { level, interval, easeFactor, timestamp, lastReview, nextReview };
}

export function generateWordId(now: number, index: number): string {
  return `w-${now}-${Math.random().toString(36).substring(2, 7)}-${index}`;
}

/**
 * Maps bulk-parsed words (from storage.parseBulkText) to UI ParsedWordItems,
 * preserving ALL SRS fields, phonetic, isStarred, category, defEn, and ex (#1).
 */
export function mapBulkWordsToParsedItems(
  words: Word[],
  existingTermsLower: Set<string>
): ParsedWordItem[] {
  return words.map((w) => ({
    term: w.term || '',
    pos: normalizePos(w.pos),
    def: w.def || '',
    defEn: w.defEn,
    phonetic: w.phonetic,
    ex: w.ex,
    category: w.category,
    ...(w.isStarred ? { isStarred: true } : {}),
    ...(typeof w.level === 'number' && Number.isFinite(w.level) ? { level: w.level } : {}),
    ...(typeof w.interval === 'number' && Number.isFinite(w.interval) ? { interval: w.interval } : {}),
    ...(typeof w.easeFactor === 'number' && Number.isFinite(w.easeFactor) ? { easeFactor: w.easeFactor } : {}),
    ...(typeof w.timestamp === 'number' && Number.isFinite(w.timestamp) ? { timestamp: w.timestamp } : {}),
    ...(typeof w.lastReview === 'number' && Number.isFinite(w.lastReview) ? { lastReview: w.lastReview } : {}),
    ...(typeof w.nextReview === 'number' && Number.isFinite(w.nextReview) ? { nextReview: w.nextReview } : {}),
    selected: true,
    alreadyExists: existingTermsLower.has((w.term || '').trim().toLowerCase())
  }));
}

/**
 * Maps selected UI ParsedWordItems back to Partial<Word>[] for handleAddWords,
 * preserving imported SRS fields (including lastReview: 0) instead of resetting (#1).
 */
export function mapSelectedBatchToPartialWords(
  items: ParsedWordItem[],
  overrideCategory?: string
): Partial<Word>[] {
  const cleanOverride = normalizeWordCategory(overrideCategory);
  return items.map((item) => {
    const fallbackCategory = normalizeWordCategory(item.category);
    const partial: Partial<Word> = {
      term: item.term.trim(),
      pos: item.pos,
      def: item.def.trim(),
      defEn: item.defEn,
      ...(item.phonetic ? { phonetic: item.phonetic } : {}),
      ...(item.isStarred ? { isStarred: true } : {}),
      ex: item.ex,
      category: cleanOverride || fallbackCategory
    };

    if (item.level !== undefined) partial.level = item.level;
    if (item.interval !== undefined) partial.interval = item.interval;
    if (item.easeFactor !== undefined) partial.easeFactor = item.easeFactor;
    if (item.timestamp !== undefined) partial.timestamp = item.timestamp;
    if (item.lastReview !== undefined) partial.lastReview = item.lastReview;
    if (item.nextReview !== undefined) partial.nextReview = item.nextReview;

    return partial;
  });
}

/**
 * Pure word-creation helper used by App.tsx handleAddWords:
 * - Deduplicates via shared isSameMeaning helper
 * - Regenerates colliding or invalid IDs (#7)
 * - Clamps level/interval/easeFactor/timestamps (#7)
 */
export function prepareWordsToAdd(
  newWordItems: Partial<Word>[],
  currentWords: Word[],
  now: number = Date.now()
): { created: Word[]; newUniqueTerms: Set<string> } {
  const existingByTerm = new Map<string, Word[]>();
  const usedIds = new Set<string>();
  for (const w of currentWords) {
    if (w.id) usedIds.add(w.id);
    const key = (w.term || '').trim().toLowerCase();
    if (!key) continue;
    const list = existingByTerm.get(key) || [];
    list.push(w);
    existingByTerm.set(key, list);
  }
  const existingTermsLower = new Set(existingByTerm.keys());

  const created: Word[] = [];
  const newUniqueTerms = new Set<string>();

  for (let idx = 0; idx < newWordItems.length; idx++) {
    const item = newWordItems[idx];
    const term = typeof item?.term === 'string' ? item.term.trim() : '';
    const pos = normalizePos(typeof item?.pos === 'string' ? item.pos : undefined);
    const def = typeof item?.def === 'string' ? item.def.trim() : '';
    const defEn = typeof item?.defEn === 'string' ? item.defEn.trim() || undefined : undefined;
    if (!term || !def) continue;

    const termLower = term.toLowerCase();
    const candidates = existingByTerm.get(termLower) || [];
    if (candidates.some((ex) => isSameMeaning({ pos, def, defEn }, ex))) {
      continue;
    }

    if (!existingTermsLower.has(termLower)) {
      newUniqueTerms.add(termLower);
    }

    const srs = clampSrsFields(item, now);

    let safeId = typeof item.id === 'string' ? item.id.trim() : '';
    if (!isValidFirestoreDocId(safeId) || usedIds.has(safeId)) {
      do {
        safeId = generateWordId(now, idx);
      } while (usedIds.has(safeId));
    }
    usedIds.add(safeId);

    const phonetic = typeof item.phonetic === 'string' ? item.phonetic.trim() || undefined : undefined;
    const ex = typeof item.ex === 'string' ? item.ex.trim() : '';

    const wordObj: Word = {
      id: safeId,
      term,
      pos,
      def,
      defEn,
      ex,
      category: normalizeWordCategory(typeof item.category === 'string' ? item.category : undefined),
      ...(phonetic ? { phonetic } : {}),
      ...(item.isStarred === true ? { isStarred: true } : {}),
      ...srs
    };

    created.push(wordObj);
    candidates.push(wordObj);
    existingByTerm.set(termLower, candidates);
  }

  return { created, newUniqueTerms };
}

/**
 * Validates and sanitizes an incoming extension postMessage word payload
 * against firestore.rules field limits so invalid entries are skipped cleanly.
 */
export function sanitizeExtensionWordPayload(raw: unknown): Partial<Word> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const term = typeof obj.term === 'string' ? obj.term.trim() : '';
  const def = typeof obj.def === 'string' ? obj.def.trim() : '';
  if (!term || term.length > 200 || !def || def.length > 5000) return null;

  const rawPos = typeof obj.pos === 'string' ? obj.pos.trim() : '';
  if (rawPos.length > 30) return null;

  const defEn = typeof obj.defEn === 'string' ? obj.defEn.trim() : undefined;
  if (defEn !== undefined && defEn.length > 5000) return null;

  const ex = typeof obj.ex === 'string' ? obj.ex.trim() : undefined;
  if (ex !== undefined && ex.length > 5000) return null;

  const category = typeof obj.category === 'string' ? obj.category.trim() : undefined;
  if (category !== undefined && category.length > 100) return null;

  const rawId = typeof obj.id === 'string' ? obj.id.trim() : undefined;
  const id = isValidFirestoreDocId(rawId) ? rawId : undefined;

  const phonetic = typeof obj.phonetic === 'string' ? obj.phonetic.trim() : undefined;

  const level = parseFiniteNumber(obj.level);
  const interval = parseFiniteNumber(obj.interval);
  const easeFactor = parseFiniteNumber(obj.easeFactor);
  const timestamp = parseFiniteNumber(obj.timestamp);
  const lastReview = parseFiniteNumber(obj.lastReview);
  const nextReview = parseFiniteNumber(obj.nextReview);

  return {
    ...(id ? { id } : {}),
    term,
    pos: normalizePos(rawPos || undefined),
    def,
    ...(defEn ? { defEn } : {}),
    ...(ex ? { ex } : {}),
    ...(category ? { category: normalizeWordCategory(category) } : {}),
    ...(phonetic && phonetic.length <= 120 ? { phonetic } : {}),
    ...(obj.isStarred === true ? { isStarred: true } : {}),
    ...(level !== undefined ? { level: Math.min(3, Math.max(0, Math.round(level))) } : {}),
    ...(interval !== undefined && interval >= 1 ? { interval: Math.min(100000, Math.round(interval)) } : {}),
    ...(easeFactor !== undefined && easeFactor > 0 ? { easeFactor: parseFloat(Math.min(5.0, Math.max(1.3, easeFactor)).toFixed(2)) } : {}),
    ...(timestamp !== undefined && timestamp > 0 && timestamp <= MAX_FIRESTORE_TIMESTAMP_MS ? { timestamp } : {}),
    ...(lastReview !== undefined && lastReview >= 0 && lastReview <= MAX_FIRESTORE_TIMESTAMP_MS ? { lastReview } : {}),
    ...(nextReview !== undefined && nextReview > 0 && nextReview <= MAX_FIRESTORE_TIMESTAMP_MS ? { nextReview } : {})
  };
}

export interface MergeImportedWordsResult {
  merged: Word[];
  importedCount: number;
  updatedCount: number;
  touchedWords: Word[];
  starredUpdates: Array<{ term: string; isStarred: boolean }>;
  renamedTerms: Array<{ oldTerm: string; newTerm: string }>;
}

/**
 * Pure O(M+N) JSON backup word merger (M-A6, M-A7):
 * - Avoids O(n^2) unshift/rebuild loops using Map indices + separate newOrder array
 * - Validates Firestore doc IDs via isValidFirestoreDocId
 * - Adopts imported SRS ONLY when imported lastReview is strictly newer than existing lastReview
 *   (never overwrites newer progress solely because imported level is higher)
 * - Updates term/def/pos on ID match and records renamedTerms / starredUpdates without side effects
 * - Deduplicates touchedWords and counts newly added vs pre-existing updated words accurately
 */
export function mergeImportedWords(
  rawList: unknown[],
  currentWords: Word[],
  now: number = Date.now()
): MergeImportedWordsResult {
  const wordsById = new Map<string, Word>();
  const idBySemantic = new Map<string, string>();
  const existingIds = new Set<string>();
  const existingOrder: string[] = [];

  const semanticKey = (term: string, pos: string, def: string) =>
    `${term.toLowerCase()}||${pos}||${def.toLowerCase()}`;

  for (const w of currentWords) {
    if (!w || !w.id) continue;
    const copy: Word = { ...w };
    wordsById.set(copy.id, copy);
    existingIds.add(copy.id);
    existingOrder.push(copy.id);
    const sk = semanticKey((copy.term || '').trim(), normalizePos(copy.pos), (copy.def || '').trim());
    if (!idBySemantic.has(sk)) idBySemantic.set(sk, copy.id);
  }

  const newOrder: string[] = [];
  const addedIds = new Set<string>();
  const updatedExistingIds = new Set<string>();
  const touchedMap = new Map<string, Word>();
  const starredUpdates: Array<{ term: string; isStarred: boolean }> = [];
  const renamedTerms: Array<{ oldTerm: string; newTerm: string }> = [];

  for (let idx = 0; idx < rawList.length; idx++) {
    const raw = rawList[idx] as Record<string, unknown>;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;

    const term = typeof raw.term === 'string' ? raw.term.trim().slice(0, 200) : '';
    const def = typeof raw.def === 'string' ? raw.def.trim().slice(0, 5000) : '';
    if (!term || !def) continue;

    const pos = normalizePos(typeof raw.pos === 'string' ? raw.pos : undefined);
    const defEn = typeof raw.defEn === 'string' ? raw.defEn.trim().slice(0, 5000) || undefined : undefined;
    const ex = typeof raw.ex === 'string' ? raw.ex.trim().slice(0, 5000) : '';
    const category = normalizeWordCategory(
      typeof raw.category === 'string' ? raw.category.slice(0, 100) : undefined
    );
    const phonetic = typeof raw.phonetic === 'string' ? raw.phonetic.trim().slice(0, 120) || undefined : undefined;
    const rawIdCandidate = typeof raw.id === 'string' ? raw.id.trim() : '';
    const validRawId = isValidFirestoreDocId(rawIdCandidate) ? rawIdCandidate : '';

    const sk = semanticKey(term, pos, def);
    const matchedById = validRawId ? wordsById.get(validRawId) : undefined;
    const matchedBySemanticId = !matchedById ? idBySemantic.get(sk) : undefined;
    const existing = matchedById || (matchedBySemanticId ? wordsById.get(matchedBySemanticId) : undefined);

    if (existing) {
      const prevTerm = (existing.term || '').trim();
      const prevPos = normalizePos(existing.pos);
      const prevDef = (existing.def || '').trim();
      const prevSk = semanticKey(prevTerm, prevPos, prevDef);
      const srs = clampSrsFields(raw as Partial<Word>, now);
      const rawLastReview = parseFiniteNumber(raw.lastReview);
      const hasValidImportedReview =
        rawLastReview !== undefined &&
        rawLastReview >= 0 &&
        rawLastReview <= MAX_FIRESTORE_TIMESTAMP_MS;
      const shouldAdoptSrs = hasValidImportedReview && rawLastReview! > (existing.lastReview || 0);

      let changed = false;
      const updated: Word = { ...existing };

      if (matchedById) {
        if (term !== prevTerm) {
          updated.term = term;
          changed = true;
          if (prevTerm) renamedTerms.push({ oldTerm: prevTerm, newTerm: term });
        }
        if (def !== prevDef) {
          updated.def = def;
          changed = true;
        }
        if (pos !== prevPos) {
          updated.pos = pos;
          changed = true;
        }
      }

      if (shouldAdoptSrs) {
        updated.level = srs.level;
        updated.interval = srs.interval;
        updated.easeFactor = srs.easeFactor;
        updated.lastReview = srs.lastReview;
        updated.nextReview = srs.nextReview;
        changed = true;
      }
      if (!updated.defEn && defEn) {
        updated.defEn = defEn;
        changed = true;
      }
      if (!updated.ex && ex) {
        updated.ex = ex;
        changed = true;
      }
      if (!updated.category && category) {
        updated.category = category;
        changed = true;
      }
      if (phonetic && !updated.phonetic) {
        updated.phonetic = phonetic;
        changed = true;
      }
      if (raw.isStarred === true && !updated.isStarred) {
        updated.isStarred = true;
        starredUpdates.push({ term: updated.term, isStarred: true });
        changed = true;
      }

      if (changed) {
        wordsById.set(updated.id, updated);
        const nextSk = semanticKey((updated.term || '').trim(), normalizePos(updated.pos), (updated.def || '').trim());
        if (prevSk !== nextSk && idBySemantic.get(prevSk) === updated.id) {
          idBySemantic.delete(prevSk);
        }
        idBySemantic.set(nextSk, updated.id);
        touchedMap.set(updated.id, updated);
        if (existingIds.has(updated.id)) {
          updatedExistingIds.add(updated.id);
        }
      }
      continue;
    }

    let safeId = validRawId;
    if (!safeId || wordsById.has(safeId)) {
      do {
        safeId = generateWordId(now, idx);
      } while (wordsById.has(safeId));
    }

    const srs = clampSrsFields(raw as Partial<Word>, now);
    const created: Word = {
      id: safeId,
      term,
      pos,
      def,
      defEn,
      ex,
      category,
      ...(phonetic ? { phonetic } : {}),
      ...(raw.isStarred === true ? { isStarred: true } : {}),
      ...srs
    };

    wordsById.set(safeId, created);
    idBySemantic.set(sk, safeId);
    newOrder.push(safeId);
    addedIds.add(safeId);
    touchedMap.set(safeId, created);
    if (created.isStarred) {
      starredUpdates.push({ term: created.term, isStarred: true });
    }
  }

  // Place newly imported words at the top (matching legacy unshift ordering) in O(N)
  const merged: Word[] = [];
  for (let i = newOrder.length - 1; i >= 0; i--) {
    const w = wordsById.get(newOrder[i]);
    if (w) merged.push(w);
  }
  for (let i = 0; i < existingOrder.length; i++) {
    const w = wordsById.get(existingOrder[i]);
    if (w) merged.push(w);
  }

  return {
    merged,
    importedCount: addedIds.size,
    updatedCount: updatedExistingIds.size,
    touchedWords: Array.from(touchedMap.values()),
    starredUpdates,
    renamedTerms
  };
}

/**
 * Merges DailyStats taking Math.max per valid date key (1..32 chars, excluding geminiApiKey).
 */
export function mergeDailyStats(base: DailyStats, incoming: unknown): DailyStats {
  const merged: DailyStats = {};
  const clampCount = (val: unknown): number => {
    const num = parseFiniteNumber(val);
    if (num === undefined || num < 0) return 0;
    return Math.min(1000000, Math.round(num));
  };

  const applyEntry = (date: string, rawEntry: any) => {
    if (!date || date.length > 32 || date === 'geminiApiKey') return;
    if (!rawEntry || typeof rawEntry !== 'object') return;
    const prev = merged[date] || { added: 0, reviewed: 0, quizzes: 0 };
    merged[date] = {
      added: Math.max(prev.added || 0, clampCount(rawEntry.added)),
      reviewed: Math.max(prev.reviewed || 0, clampCount(rawEntry.reviewed)),
      quizzes: Math.max(prev.quizzes || 0, clampCount(rawEntry.quizzes))
    };
  };

  if (base && typeof base === 'object') {
    for (const [k, v] of Object.entries(base)) applyEntry(k, v);
  }
  if (incoming && typeof incoming === 'object' && !Array.isArray(incoming)) {
    for (const [k, v] of Object.entries(incoming as Record<string, any>)) applyEntry(k, v);
  }
  return merged;
}
