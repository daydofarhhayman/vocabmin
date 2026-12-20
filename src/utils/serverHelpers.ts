/**
 * Pure helper utilities shared between server.ts and local unit tests.
 * Kept free of side effects so they can be imported directly without starting Express.
 */
import { buildClozeRegex } from './cloze.ts';

export function parseJsonSafe<T = any>(rawText?: string | null): T | null {
  if (typeof rawText !== 'string') return null;
  let text = rawText.trim();
  if (!text) return null;

  const tryParse = (candidate: string): T | null => {
    try {
      return JSON.parse(candidate) as T;
    } catch {
      return null;
    }
  };

  // 1. Direct parse
  const direct = tryParse(text);
  if (direct !== null) return direct;

  // 2. Strip full or embedded markdown code fences (```json ... ``` or ``` ... ```)
  const embeddedFence = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (embeddedFence && embeddedFence[1]) {
    const fenced = embeddedFence[1].trim();
    const parsedFence = tryParse(fenced);
    if (parsedFence !== null) return parsedFence;
    text = fenced;
  }

  // 3. Extract outermost JSON array or object, preferring whichever delimiter appears earlier
  const firstArr = text.indexOf('[');
  const lastArr = text.lastIndexOf(']');
  const firstObj = text.indexOf('{');
  const lastObj = text.lastIndexOf('}');

  const tryArray = (): T | null => {
    if (firstArr !== -1 && lastArr > firstArr) {
      return tryParse(text.slice(firstArr, lastArr + 1));
    }
    return null;
  };
  const tryObject = (): T | null => {
    if (firstObj !== -1 && lastObj > firstObj) {
      return tryParse(text.slice(firstObj, lastObj + 1));
    }
    return null;
  };

  const preferArray = firstArr !== -1 && (firstObj === -1 || firstArr < firstObj);
  if (preferArray) {
    return tryArray() ?? tryObject();
  }
  return tryObject() ?? tryArray();
}

export type ParseAiJsonResult<T> =
  | { ok: true; data: T }
  | { ok: false; reason: 'EMPTY_AI_RESPONSE' | 'INVALID_AI_JSON' };

/**
 * Unified AI JSON parser with empty-response detection and optional required-field check.
 */
export function parseAiJson<T = any>(
  response: { text?: string | null } | null | undefined,
  requiredFields?: string[]
): ParseAiJsonResult<T> {
  const raw = typeof response?.text === 'string' ? response.text.trim() : '';
  if (!raw) {
    return { ok: false, reason: 'EMPTY_AI_RESPONSE' };
  }

  const parsed = parseJsonSafe<T>(raw);
  if (parsed === null || parsed === undefined || typeof parsed !== 'object') {
    return { ok: false, reason: 'INVALID_AI_JSON' };
  }

  if (requiredFields && requiredFields.length > 0 && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, any>;
    for (const field of requiredFields) {
      const val = obj[field];
      if (val === undefined || val === null) {
        return { ok: false, reason: 'INVALID_AI_JSON' };
      }
      if (typeof val === 'string' && !val.trim()) {
        return { ok: false, reason: 'EMPTY_AI_RESPONSE' };
      }
      if (Array.isArray(val) && val.length === 0) {
        return { ok: false, reason: 'EMPTY_AI_RESPONSE' };
      }
    }
  }

  return { ok: true, data: parsed };
}

const VALID_CHINESE_REDUPLICATIONS = ['了了分明', '草草了了', '是是非非', '在在皆是'];

/**
 * Cleans accidental duplicated Chinese functional particles (e.g. "圓形的的水果" -> "圓形的水果")
 * while preserving legitimate idioms/reduplications such as "是是非非", "了了分明", "在在皆是".
 */
export function sanitizeChineseDef(text?: string | null): string {
  if (typeof text !== 'string') return '';
  let result = text.trim();
  if (!result) return '';

  const placeholders: Array<{ token: string; original: string }> = [];
  for (let i = 0; i < VALID_CHINESE_REDUPLICATIONS.length; i++) {
    const idiom = VALID_CHINESE_REDUPLICATIONS[i];
    if (result.includes(idiom)) {
      const token = `\uE000${i}\uE001`;
      placeholders.push({ token, original: idiom });
      result = result.split(idiom).join(token);
    }
  }

  result = result
    .replace(/的{2,}/g, '的')
    .replace(/([了在是和與之])\1+/g, '$1')
    .replace(/\s{2,}/g, ' ');

  for (const { token, original } of placeholders) {
    result = result.split(token).join(original);
  }
  return result;
}

/**
 * Normalizes Mainland Chinese grammar terminology to Taiwan Traditional Chinese usage.
 */
export function normalizeTaiwanGrammarTerms(text?: string | null): string {
  if (typeof text !== 'string') return '';
  return text
    .replace(/獨立分句/g, '獨立子句')
    .replace(/主要分句/g, '主要子句')
    .replace(/從屬分句/g, '從屬子句')
    .replace(/關係分句/g, '關係子句')
    .replace(/名詞分句/g, '名詞子句')
    .replace(/副詞分句/g, '副詞子句')
    .replace(/同位語從句/g, '同位語子句')
    .replace(/從句/g, '子句');
}

export function normalizeGrammarTermsDeep<T>(value: T): T {
  if (typeof value === 'string') {
    return normalizeTaiwanGrammarTerms(value) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeGrammarTermsDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      out[k] = normalizeGrammarTermsDeep(v);
    }
    return out as T;
  }
  return value;
}

export function normalizePosTagServer(raw?: string | null): 'n.' | 'v.' | 'adj.' | 'adv.' | 'phr.' | 'other' {
  const s = String(raw || '').toLowerCase().trim();
  if (!s) return 'other';
  if (s === 'phr.' || s === 'phr' || s.startsWith('phr ') || s.includes('phrase') || s.includes('idiom') || s.includes('片語') || s.includes('詞組') || s.includes('短語')) return 'phr.';
  if (s === 'adv.' || s === 'adv' || s.startsWith('adv ') || s.includes('adverb') || s.includes('副詞')) return 'adv.';
  if (s === 'adj.' || s === 'adj' || s.startsWith('adj ') || s.includes('adjective') || s.includes('形容詞')) return 'adj.';
  if (s === 'pron.' || s === 'pron' || s.includes('pronoun') || s.includes('代名詞') || s === 'prep.' || s === 'prep' || s.includes('preposition') || s.includes('介系詞') || s === 'conj.' || s === 'conj' || s.includes('conjunction') || s.includes('連接詞')) return 'other';
  if (s === 'n.' || s === 'n' || s.startsWith('n ') || /\bnoun\b/.test(s) || s.includes('名')) return 'n.';
  if (s === 'v.' || s === 'v' || s.startsWith('v ') || s.startsWith('vt') || s.startsWith('vi') || /\bverb\b/.test(s) || s.includes('動')) return 'v.';
  return 'other';
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

export function stripOptionPrefix(opt: unknown): string {
  // Require explicit punctuation after A-D so real English sentences like "A dog runs" are never stripped.
  return String(opt ?? '').replace(/^[A-D](?:\.(?=\s|$)|[)）、:：])\s*/i, '').trim();
}

/**
 * Rewrites ambiguous/0-based "選項 0..3" references in explanations into letter labels "選項 A..D".
 * - If the explanation references 0 (e.g. "選項 0"), treat all 0..3 references as 0-based.
 * - Else if rawIdx === 0 and it mentions 1..3 as answer numbers, avoid guessing wrong letters.
 * - Else if it unambiguously matches 1-based (1..4 without 0), remap 1..4 -> A..D using the final option map.
 */
/**
 * Rewrites unambiguous numeric option references in explanations into letter labels "選項 A..D".
 * - If the explanation references 0 (without contradictory 4), treat 0..3 as 0-based.
 * - If the explanation references 4 (without contradictory 0), treat 1..4 as 1-based.
 * - If both 0 and 4 appear on a 4-option map, or only ambiguous 1..3 appear, leave unchanged (Small 2).
 */
export function normalizeOptionNumberReferences(
  explanation: string,
  rawIdx: number,
  newIdx: number,
  indexMap?: Map<number, number>
): string {
  if (!explanation) return '';
  const hasZeroOption = /(?:選項|option)\s*0(?!(?:\d|\.\d))/i.test(explanation);
  const hasFourOption = /(?:選項|option)\s*4(?!(?:\d|\.\d))/i.test(explanation);

  if (hasZeroOption && hasFourOption && !indexMap?.has(4)) {
    return explanation;
  }

  if (hasZeroOption) {
    return explanation.replace(/(選項|option)\s*([0-3])(?!(?:\d|\.\d))/gi, (match, label, d) => {
      const oldIdx = Number(d);
      const mappedIdx = indexMap ? (indexMap.get(oldIdx) ?? oldIdx) : (oldIdx === rawIdx ? newIdx : oldIdx);
      const letter = OPTION_LETTERS[mappedIdx];
      return letter ? `${label} ${letter}` : match;
    });
  }

  if (hasFourOption) {
    return explanation.replace(/(選項|option)\s*([1-4])(?!(?:\d|\.\d))/gi, (match, label, d) => {
      const oldIdx = Number(d) - 1;
      const mappedIdx = indexMap ? (indexMap.get(oldIdx) ?? oldIdx) : (oldIdx === rawIdx ? newIdx : oldIdx);
      const letter = OPTION_LETTERS[mappedIdx];
      return letter ? `${label} ${letter}` : match;
    });
  }

  // Only 1..3 appeared without 0 or 4 — genuinely ambiguous between 0-based and 1-based, so do NOT guess.
  return explanation;
}

/**
 * Shared sanitizer for reading comprehension quiz questions across all 3 paths:
 * /api/ai/import-article, /api/ai/generate-article, /api/ai/generate-quiz.
 *
 * Guarantees:
 * - correctAnswerIndex is resolved against the PRE-filter options array before deduplication.
 * - Out-of-range or non-integer index, empty correct option, or != 4 unique options drops the question.
 * - Zero-based "選項 0/1/2/3" references in explanations are rewritten to "選項 A/B/C/D".
 */
export function sanitizeReadingQuizQuestions(rawQuiz: unknown): Array<{
  question: string;
  options: string[];
  correctAnswerIndex: number;
  explanation: string;
}> {
  if (!Array.isArray(rawQuiz)) return [];

  const sanitized: Array<{
    question: string;
    options: string[];
    correctAnswerIndex: number;
    explanation: string;
  }> = [];

  for (const item of rawQuiz) {
    if (!item || typeof item !== 'object') continue;
    const q = item as Record<string, any>;
    const question = String(q.question || '').trim();
    if (!question || !Array.isArray(q.options)) continue;

    const rawOptions = q.options.map((opt: unknown) => stripOptionPrefix(opt));
    const rawIdx = q.correctAnswerIndex;
    if (typeof rawIdx !== 'number' || !Number.isInteger(rawIdx) || rawIdx < 0 || rawIdx >= rawOptions.length) {
      continue;
    }

    const correctText = rawOptions[rawIdx];
    if (!correctText) continue;

    // Filter empties & deduplicate case-insensitively while preserving order
    const seen = new Set<string>();
    const deduped: string[] = [];
    for (const opt of rawOptions) {
      if (!opt) continue;
      const key = opt.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        deduped.push(opt);
      }
    }

    if (deduped.length !== 4) continue;

    const newIdx = deduped.findIndex((o) => o.toLowerCase() === correctText.toLowerCase());
    if (newIdx < 0 || newIdx >= 4) continue;

    const indexMap = new Map<number, number>();
    for (let i = 0; i < rawOptions.length; i++) {
      const k = rawOptions[i].toLowerCase();
      if (!k) continue;
      const mapped = deduped.findIndex((o) => o.toLowerCase() === k);
      if (mapped !== -1) indexMap.set(i, mapped);
    }

    let explanation = normalizeTaiwanGrammarTerms(String(q.explanation || '').trim());
    if (explanation) {
      explanation = normalizeOptionNumberReferences(explanation, rawIdx, newIdx, indexMap);
    }

    sanitized.push({
      question,
      options: deduped,
      correctAnswerIndex: newIdx,
      explanation: explanation || `正確答案為 ${OPTION_LETTERS[newIdx]}. ${correctText}。`
    });
  }

  return sanitized;
}

function breakAnswerPatterns<T extends { options: string[]; correctIndex: number }>(
  items: T[],
  rng: () => number = Math.random
): void {
  const n = items.length;
  if (n < 3) return;

  const swapItemIndex = (item: T, avoidIdx: number) => {
    if (!Array.isArray(item.options) || item.options.length < 4) return;
    const candidates = [0, 1, 2, 3].filter((i) => i !== item.correctIndex && i !== avoidIdx);
    const pick = candidates.length > 0 ? Math.floor(rng() * candidates.length) : 0;
    const target = candidates[Math.min(Math.max(pick, 0), Math.max(candidates.length - 1, 0))] ?? (item.correctIndex === 0 ? 2 : 0);
    const opts = [...item.options];
    const tmp = opts[item.correctIndex];
    opts[item.correctIndex] = opts[target];
    opts[target] = tmp;
    item.options = opts;
    item.correctIndex = target;
  };

  const idxs = items.map((q) => q.correctIndex);
  const isAscending = idxs.every((v, i) => i === 0 || v === idxs[i - 1] + 1);
  const isDescending = idxs.every((v, i) => i === 0 || v === idxs[i - 1] - 1);
  const isAlternating = n >= 4 && idxs.every((v, i) => v === idxs[i % 2]) && idxs[0] !== idxs[1];

  if (isAscending || isDescending || isAlternating) {
    swapItemIndex(items[n - 1], idxs[n - 2]);
  }

  // Break dominant single index (e.g., 3+ out of 4 same answer slot)
  const threshold = Math.ceil(n * 0.75);
  const counts = [0, 0, 0, 0];
  for (const q of items) {
    if (q.correctIndex >= 0 && q.correctIndex < 4) counts[q.correctIndex]++;
  }
  const dominant = counts.findIndex((c) => c >= threshold);
  if (dominant !== -1) {
    let changed = 0;
    const needChanges = counts[dominant] - (threshold - 1);
    for (let i = n - 1; i >= 0 && changed < needChanges; i--) {
      if (items[i].correctIndex === dominant) {
        swapItemIndex(items[i], dominant);
        changed++;
      }
    }
  }
}

export function postProcessQuizCoachQuestions<
  T extends {
    stemEn?: string;
    options?: string[];
    correctIndex?: number;
    answer?: string;
    targetTerm?: string;
    explanationZh?: string;
  }
>(
  questions: T[],
  rng: () => number = Math.random
): T[] {
  if (!Array.isArray(questions)) return [];

  const staged: Array<{
    item: T & { stemEn: string; options: string[]; correctIndex: number; explanationZh: string };
    rawOptions: string[];
    rawCorrectIndex: number;
    rawCorrectText: string;
    rawExp: string;
  }> = [];

  for (const q of questions) {
    if (!q || typeof q !== 'object' || !Array.isArray(q.options)) continue;

    // 1. Validate correctIndex against PRE-filter rawOptions (never default invalid index to 0)
    const rawOptions = q.options.map((opt) => stripOptionPrefix(opt));
    const rawCorrectIndex = q.correctIndex;
    if (
      typeof rawCorrectIndex !== 'number' ||
      !Number.isInteger(rawCorrectIndex) ||
      rawCorrectIndex < 0 ||
      rawCorrectIndex >= rawOptions.length
    ) {
      continue;
    }

    const rawCorrectText = rawOptions[rawCorrectIndex];
    if (!rawCorrectText) continue;
    const correctLower = rawCorrectText.toLowerCase();

    // 2. Filter empties & deduplicate; require exactly 4 distinct options
    const seen = new Set<string>();
    const options: string[] = [];
    for (const opt of rawOptions) {
      if (!opt) continue;
      const k = opt.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        options.push(opt);
      }
    }
    if (options.length !== 4) continue;
    if (!options.some((o) => o.toLowerCase() === correctLower)) continue;

    // 3. Inflection-aware stem masking using shared cloze.ts regex (prevent inflected leaks)
    let stemEn = String(q.stemEn || '').trim();
    if (!stemEn) continue;

    const answerRegex = buildClozeRegex(rawCorrectText);
    stemEn = stemEn.replace(answerRegex, '______');
    const hasDistinctTarget = Boolean(
      q.targetTerm && q.targetTerm.trim() && q.targetTerm.trim().toLowerCase() !== correctLower
    );
    if (hasDistinctTarget) {
      stemEn = stemEn.replace(buildClozeRegex(q.targetTerm!), '______');
    }

    // Must contain a blank AND must not leak any inflected form of the answer or targetTerm
    if (!/_{3,}/.test(stemEn)) continue;
    const leakCheckRegex = buildClozeRegex(rawCorrectText);
    leakCheckRegex.lastIndex = 0;
    if (leakCheckRegex.test(stemEn)) continue;
    if (hasDistinctTarget) {
      const targetLeakRegex = buildClozeRegex(q.targetTerm!);
      targetLeakRegex.lastIndex = 0;
      if (targetLeakRegex.test(stemEn)) continue;
    }

    // 4. Fisher-Yates shuffle
    const shuffledOptions = [...options];
    for (let i = shuffledOptions.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffledOptions[i], shuffledOptions[j]] = [shuffledOptions[j], shuffledOptions[i]];
    }

    const correctIndex = shuffledOptions.findIndex((o) => o.toLowerCase() === correctLower);
    if (correctIndex < 0 || correctIndex >= 4) continue;

    const rawExp = normalizeTaiwanGrammarTerms(String(q.explanationZh || '').trim());
    staged.push({
      item: {
        ...q,
        stemEn,
        options: shuffledOptions,
        correctIndex,
        explanationZh: ''
      },
      rawOptions,
      rawCorrectIndex,
      rawCorrectText,
      rawExp
    });
  }

  // 5. Break predictable sequences (ascending, descending, alternating, dominant index)
  const items = staged.map((s) => s.item);
  breakAnswerPatterns(items, rng);

  // 6. M-B1: Finalize explanationZh AFTER dedupe, shuffle, AND breakAnswerPatterns swaps,
  // using a pre-filter rawOptions -> final item.options index map.
  for (const entry of staged) {
    const { item, rawOptions, rawCorrectIndex, rawCorrectText, rawExp } = entry;
    const finalIndexMap = new Map<number, number>();
    for (let i = 0; i < rawOptions.length; i++) {
      const k = rawOptions[i].toLowerCase();
      if (!k) continue;
      const finalIdx = item.options.findIndex((o) => o.toLowerCase() === k);
      if (finalIdx !== -1) finalIndexMap.set(i, finalIdx);
    }

    if (!rawExp) {
      item.explanationZh = `正確答案為 ${OPTION_LETTERS[item.correctIndex]}. ${rawCorrectText}。`;
      continue;
    }

    // Remap any explicit "選項 A..D" / "Option A..D" in one simultaneous pass BEFORE numeric rewrite
    let exp = rawExp.replace(/(選項|option)\s*([A-D])(?![a-zA-Z0-9])/gi, (match, label, letterRaw) => {
      const oldIdx = OPTION_LETTERS.indexOf(String(letterRaw).toUpperCase() as any);
      if (oldIdx < 0) return match;
      const finalIdx = finalIndexMap.get(oldIdx);
      const nextLetter = finalIdx !== undefined ? OPTION_LETTERS[finalIdx] : undefined;
      return nextLetter ? `${label} ${nextLetter}` : match;
    });
    exp = normalizeOptionNumberReferences(exp, rawCorrectIndex, item.correctIndex, finalIndexMap);
    item.explanationZh = exp;
  }

  return items;
}

export type WordAllMeaningsStatus = 'valid' | 'inflected' | 'typo' | 'invalid';

const VALID_WORD_ALL_MEANINGS_STATUSES = new Set<WordAllMeaningsStatus>([
  'valid',
  'inflected',
  'typo',
  'invalid'
]);

export type WordAllMeaningsStatusDecision =
  | { action: 'use'; status: WordAllMeaningsStatus }
  | { action: 'reject_502'; reason: 'INVALID_AI_STATUS'; rawStatus: string }
  | { action: 'fallback'; reason: 'INVALID_AI_STATUS'; rawStatus: string };

/**
 * Resolves AI word-all-meanings status strictly without coercing unknown/missing values to 'valid' (M-B2).
 */
export function resolveWordAllMeaningsStatus(
  rawStatus: unknown,
  forceAI: boolean
): WordAllMeaningsStatusDecision {
  const normalized = typeof rawStatus === 'string' ? rawStatus.trim().toLowerCase() : '';
  if (VALID_WORD_ALL_MEANINGS_STATUSES.has(normalized as WordAllMeaningsStatus)) {
    return { action: 'use', status: normalized as WordAllMeaningsStatus };
  }
  return forceAI
    ? { action: 'reject_502', reason: 'INVALID_AI_STATUS', rawStatus: normalized }
    : { action: 'fallback', reason: 'INVALID_AI_STATUS', rawStatus: normalized };
}

export interface SmartCategorizeGroup {
  category: string;
  terms: string[];
  reasonZh: string;
}

/**
 * Grounds AI smart_categorize groups strictly against input words (M-B3):
 * - Checks non-empty category BEFORE recording assignedLower (prevents stealing terms).
 * - Drops any AI-hallucinated term not present in validTerms.
 */
export function sanitizeSmartCategorizeGroups(
  rawGroups: unknown,
  validTerms: Array<{ term?: string } | string>
): SmartCategorizeGroup[] {
  const validTermMap = new Map<string, string>();
  for (const item of validTerms || []) {
    const t = String(typeof item === 'string' ? item : item?.term || '').trim();
    if (t && !validTermMap.has(t.toLowerCase())) {
      validTermMap.set(t.toLowerCase(), t);
    }
  }

  const assignedLower = new Set<string>();
  const cleaned: SmartCategorizeGroup[] = [];
  for (const g of Array.isArray(rawGroups) ? rawGroups : []) {
    const category = String((g as any)?.category || '').trim();
    if (!category) continue;
    const terms: string[] = [];
    for (const rawTerm of Array.isArray((g as any)?.terms) ? (g as any).terms : []) {
      const key = String(rawTerm || '').trim().toLowerCase();
      if (!key || assignedLower.has(key)) continue;
      const canonical = validTermMap.get(key);
      if (!canonical) continue;
      assignedLower.add(key);
      terms.push(canonical);
    }
    if (terms.length > 0) {
      cleaned.push({
        category,
        terms,
        reasonZh: String((g as any)?.reasonZh || '').trim()
      });
    }
  }
  return cleaned;
}

export const BASIC_EVERYDAY_WORDS = new Set<string>([
  'team', 'meeting', 'project', 'work', 'office', 'company', 'people', 'person',
  'student', 'school', 'teacher', 'time', 'year', 'month', 'week', 'day',
  'good', 'great', 'nice', 'small', 'large', 'big', 'new', 'old', 'first', 'last',
  'long', 'short', 'important', 'different', 'make', 'plan', 'help', 'need', 'want',
  'use', 'find', 'give', 'tell', 'call', 'ask', 'try', 'feel', 'become', 'leave',
  'keep', 'start', 'show', 'hear', 'play', 'move', 'live', 'believe', 'bring',
  'happen', 'write', 'provide', 'sit', 'stand', 'lose', 'pay', 'meet', 'include',
  'continue', 'set', 'learn', 'change', 'lead', 'understand', 'watch', 'follow',
  'stop', 'create', 'speak', 'read', 'allow', 'add', 'spend', 'grow', 'open',
  'walk', 'win', 'offer', 'remember', 'love', 'consider', 'appear', 'buy', 'wait',
  'serve', 'die', 'send', 'expect', 'build', 'stay', 'fall', 'cut', 'reach', 'kill',
  'remain', 'suggest', 'raise', 'pass', 'sell', 'require', 'report', 'decide', 'pull',
  'group', 'world', 'life', 'hand', 'part', 'child', 'eye', 'woman', 'man', 'place',
  'case', 'point', 'government', 'number', 'night', 'home', 'water', 'room', 'mother',
  'father', 'area', 'money', 'story', 'fact', 'lot', 'right', 'study', 'book', 'job',
  'word', 'business', 'issue', 'side', 'kind', 'head', 'house', 'service', 'friend',
  'power', 'hour', 'game', 'line', 'end', 'member', 'law', 'car', 'city', 'community',
  'name', 'president', 'idea', 'kid', 'body', 'information', 'back', 'parent', 'face',
  'others', 'level', 'door', 'health', 'art', 'war', 'history', 'party', 'result',
  'morning', 'reason', 'research', 'girl', 'boy', 'guy', 'moment', 'air', 'force',
  'education', 'today', 'tomorrow', 'yesterday', 'problem', 'question', 'answer',
  'thing', 'way', 'family', 'food', 'happy', 'easy', 'hard', 'fast', 'slow', 'high', 'low',
  'email', 'phone', 'table', 'chair', 'paper', 'system', 'music', 'video', 'class',
  'color', 'colour', 'movie', 'drink', 'lunch', 'dinner', 'staff', 'boss'
]);

function termAppearsInSource(term: string, sourceText: string): boolean {
  const clean = term.trim();
  if (!clean) return false;
  const rx = buildClozeRegex(clean);
  rx.lastIndex = 0;
  if (rx.test(sourceText)) return true;
  if (clean.includes(' ')) {
    return sourceText.toLowerCase().includes(clean.toLowerCase());
  }
  return false;
}

export function filterExtractedVocabularyWithMeta<T extends { term?: string; level?: string }>(
  items: T[],
  sourceText?: string
): { items: T[]; relaxedFilter: boolean } {
  if (!Array.isArray(items)) return { items: [], relaxedFilter: false };

  const deduped: T[] = [];
  const seen = new Set<string>();
  const hasSource = typeof sourceText === 'string' && sourceText.trim().length > 0;

  for (const item of items) {
    const term = String(item?.term || '').trim();
    if (!term) continue;
    if (hasSource && !termAppearsInSource(term, sourceText!)) continue;
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }

  // Strict: exclude BASIC_EVERYDAY_WORDS and A1/A2
  const strict = deduped.filter((item) => {
    const key = String(item.term || '').trim().toLowerCase();
    const level = String(item.level || '').toUpperCase().trim();
    if (BASIC_EVERYDAY_WORDS.has(key)) return false;
    if (level === 'A1' || level === 'A2') return false;
    return true;
  });

  if (strict.length > 0) return { items: strict, relaxedFilter: false };

  // Fallback: relax ONLY A2 while still excluding BASIC_EVERYDAY_WORDS and A1
  const relaxed = deduped.filter((item) => {
    const key = String(item.term || '').trim().toLowerCase();
    const level = String(item.level || '').toUpperCase().trim();
    if (BASIC_EVERYDAY_WORDS.has(key)) return false;
    if (level === 'A1') return false;
    return true;
  });

  return { items: relaxed, relaxedFilter: relaxed.length > 0 };
}

export function filterExtractedVocabulary<T extends { term?: string; level?: string }>(
  items: T[],
  sourceText?: string
): T[] {
  return filterExtractedVocabularyWithMeta(items, sourceText).items;
}

/**
 * Lightweight post-check for Writing Clinic outputs (#13):
 * 1. Filters `upgradedVocabulary` to keep only terms that appear in at least one rewritten version.
 * 2. Detects simple demonstrative singular/plural flips (e.g. "this apple" -> "these apples")
 *    when diagnostics does not explicitly mention singular/plural corrections.
 */
export function validateWritingClinicResult<T extends Record<string, any>>(
  draft: string,
  clinicData: T
): T & { qualityWarnings: string[] } {
  const warnings: string[] = [];
  if (!clinicData || typeof clinicData !== 'object') {
    return Object.assign({}, clinicData || {}, { qualityWarnings: warnings }) as T & { qualityWarnings: string[] };
  }

  const rewrites = [
    String(clinicData.correctedVersion?.text || ''),
    String(clinicData.nativeNaturalVersion?.text || ''),
    String(clinicData.advancedC1Version?.text || '')
  ];
  const combinedRewrites = rewrites.join('\n');

  const out: Record<string, any> = { ...clinicData };

  // 1. Verify upgradedVocabulary actually appears in the rewritten text
  if (Array.isArray(clinicData.upgradedVocabulary) && combinedRewrites.trim()) {
    const kept = clinicData.upgradedVocabulary.filter((item: any) => {
      const term = String(item?.term || '').trim();
      if (!term) return false;
      return termAppearsInSource(term, combinedRewrites);
    });
    if (kept.length < clinicData.upgradedVocabulary.length) {
      const droppedCount = clinicData.upgradedVocabulary.length - kept.length;
      warnings.push(`已自動移除 ${droppedCount} 個未出現在改寫句中的推薦詞彙。`);
    }
    out.upgradedVocabulary = kept;
  }

  // 2. Check demonstrative singular/plural drift (this/that + noun -> these/those + noun+s)
  const diagnosticsText = JSON.stringify(clinicData.diagnostics || '').toLowerCase();
  const mentionsNumberChange = /單複數|複數|單數|plural|singular/.test(diagnosticsText);

  if (!mentionsNumberChange && draft && combinedRewrites) {
    const driftPairs: Array<{ from: string; to: string }> = [];
    const singularDemo = /\b(this|that)\s+([a-z]{3,})\b/gi;
    let match: RegExpExecArray | null;
    while ((match = singularDemo.exec(draft)) !== null) {
      const det = match[1].toLowerCase();
      const noun = match[2].toLowerCase();
      const pluralDet = det === 'this' ? 'these' : 'those';
      const pluralPattern = new RegExp(`\\b${pluralDet}\\s+${noun}e?s\\b`, 'i');
      if (pluralPattern.test(combinedRewrites)) {
        driftPairs.push({ from: `${det} ${noun}`, to: `${pluralDet} ${noun}s` });
      }
    }

    if (driftPairs.length > 0) {
      const sample = driftPairs[0];
      warnings.push(`提示：改寫結果疑似改變了原句單複數（"${sample.from}" → "${sample.to}"），請留意語意是否符合原意。`);
    }
  }

  // 3. Advisory check: suspicious added sensory adjectives absent from original draft
  if (draft && combinedRewrites) {
    const draftLower = draft.toLowerCase();
    const sensoryWords = ['crisp', 'juicy', 'tangy', 'fragrant', 'aromatic', 'savory', 'savoury', 'succulent', 'velvety', 'mouthwatering', 'scrumptious', 'zesty', 'luscious'];
    const addedSensory = sensoryWords.filter((w) => {
      const rx = new RegExp(`\\b${w}\\b`, 'i');
      return rx.test(combinedRewrites) && !rx.test(draftLower);
    });
    if (addedSensory.length > 0) {
      warnings.push(`提示：改寫結果新增了原句未提及的感官形容詞（${addedSensory.slice(0, 3).join(', ')}），請確認是否符合原意。`);
    }
  }

  if (warnings.length > 0) {
    const baseComment = String(out.overallCommentZh || '').trim();
    const note = warnings.join(' ');
    out.overallCommentZh = baseComment ? `${baseComment}\n\n（品檢提醒：${note}）` : `（品檢提醒：${note}）`;
  }

  out.qualityWarnings = warnings;
  return out as T & { qualityWarnings: string[] };
}

export type MerriamWebsterEdition = 'learners' | 'collegiate';

export type MerriamWebsterFailureReason =
  | 'not_found'
  | 'invalid_key'
  | 'wrong_edition'
  | 'rate_limited'
  | 'timeout'
  | 'network_error'
  | 'upstream_error'
  | 'translation_failed'
  | 'unsupported_input';

export type MerriamWebsterHttpClassification =
  | { kind: 'entries'; entries: any[] }
  | { kind: 'suggestions'; suggestions: string[] }
  | { kind: 'not_found' }
  | { kind: 'wrong_edition'; message: string; httpStatus: number }
  | { kind: 'invalid_key'; message: string; httpStatus: number }
  | { kind: 'rate_limited'; message: string; httpStatus: number }
  | { kind: 'upstream_error'; message: string; httpStatus: number };

/**
 * Trims whitespace and strips matching surrounding single or double quotes from an API key value.
 */
export function normalizeApiKeyValue(raw?: string): string {
  const trimmed = String(raw ?? '').trim();
  if (trimmed.length >= 2) {
    const first = trimmed[0];
    const last = trimmed[trimmed.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return trimmed.slice(1, -1).trim();
    }
  }
  return trimmed;
}

/**
 * Redacts known secret values and query-string key parameters from arbitrary diagnostic text.
 */
export function redactSecretFromText(text: string, secrets?: Array<string | undefined>): string {
  let out = String(text ?? '');
  if (Array.isArray(secrets)) {
    for (const raw of secrets) {
      const secret = normalizeApiKeyValue(raw);
      if (secret.length >= 6) {
        out = out.split(secret).join('[REDACTED]');
      }
      const trimmedRaw = String(raw ?? '').trim();
      if (trimmedRaw.length >= 6 && trimmedRaw !== secret) {
        out = out.split(trimmedRaw).join('[REDACTED]');
      }
    }
  }
  out = out.replace(/([?&]key=)[^&\s]+/gi, '$1[REDACTED]');
  return out;
}

/**
 * Classifies a Merriam-Webster API v3 HTTP response accurately, distinguishing wrong edition,
 * invalid key, rate limiting, upstream errors, genuine not-found, spelling suggestions, and entries.
 */
export function classifyMerriamWebsterHttpResponse(
  status: number,
  rawText: string,
  secrets?: Array<string | undefined>
): MerriamWebsterHttpClassification {
  const body = String(rawText ?? '').trim();
  const snippet = redactSecretFromText(body.replace(/\s+/g, ' ').slice(0, 160), secrets);

  if (status === 429 || /rate limit|quota|too many requests/i.test(body)) {
    return {
      kind: 'rate_limited',
      message: snippet || `HTTP ${status} rate limited`,
      httpStatus: status
    };
  }

  if (/not subscribed for this reference/i.test(body)) {
    return {
      kind: 'wrong_edition',
      message: snippet || 'Invalid API key. Not subscribed for this reference.',
      httpStatus: status
    };
  }

  if (
    status === 401 ||
    status === 403 ||
    /invalid api key|key is required|missing.*key|api key/i.test(body)
  ) {
    return {
      kind: 'invalid_key',
      message: snippet || `HTTP ${status} invalid API key`,
      httpStatus: status
    };
  }

  if (status < 200 || status >= 300) {
    return {
      kind: 'upstream_error',
      message: snippet || `HTTP ${status} upstream error`,
      httpStatus: status
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return {
      kind: 'upstream_error',
      message: snippet || 'Non-JSON response from Merriam-Webster API',
      httpStatus: status
    };
  }

  if (!Array.isArray(parsed)) {
    return {
      kind: 'upstream_error',
      message: snippet || 'Unexpected non-array JSON response from Merriam-Webster API',
      httpStatus: status
    };
  }

  if (parsed.length === 0) {
    return { kind: 'not_found' };
  }

  if (typeof parsed[0] === 'string') {
    const suggestions = parsed
      .filter((s: unknown): s is string => typeof s === 'string' && /^[a-zA-Z\s'-]+$/.test(s))
      .slice(0, 4);
    return suggestions.length > 0 ? { kind: 'suggestions', suggestions } : { kind: 'not_found' };
  }

  if (typeof parsed[0] === 'object' && parsed[0] !== null) {
    return { kind: 'entries', entries: parsed };
  }

  return {
    kind: 'upstream_error',
    message: snippet || 'Unexpected entry type in Merriam-Webster API response',
    httpStatus: status
  };
}

const MW_FAILURE_PRIORITY: MerriamWebsterFailureReason[] = [
  'invalid_key',
  'wrong_edition',
  'rate_limited',
  'timeout',
  'network_error',
  'upstream_error',
  'translation_failed',
  'unsupported_input',
  'not_found'
];

/**
 * Picks the highest-priority actionable failure reason when multiple MW editions were attempted.
 */
export function pickPrimaryMwFailureReason(
  reasons: MerriamWebsterFailureReason[]
): MerriamWebsterFailureReason {
  if (!Array.isArray(reasons) || reasons.length === 0) return 'upstream_error';
  for (const candidate of MW_FAILURE_PRIORITY) {
    if (reasons.includes(candidate)) return candidate;
  }
  return reasons[0];
}

function getMwFailureLabelPrefix(reason?: MerriamWebsterFailureReason): string {
  switch (reason) {
    case 'not_found':
    case 'unsupported_input':
      return '韋氏辭典未收錄';
    case 'invalid_key':
      return '韋氏 API 金鑰無效';
    case 'wrong_edition':
      return '韋氏 API 金鑰與辭典版本不符';
    case 'rate_limited':
      return '韋氏 API 配額達上限';
    case 'timeout':
      return '韋氏 API 連線逾時';
    case 'network_error':
      return '韋氏 API 連線失敗';
    case 'upstream_error':
      return '韋氏服務暫時異常';
    case 'translation_failed':
      return '韋氏釋義中譯失敗';
    default:
      return '韋氏 API 查詢失敗';
  }
}

/**
 * Builds truthful source labels when lookup falls back from Merriam-Webster to AI or Google Dictionary.
 */
export function buildMerriamWebsterFallbackSourceLabel(opts: {
  targetSource: 'ai' | 'dictionary';
  forceAI?: boolean;
  hasMwKey: boolean;
  mwFailureReason?: MerriamWebsterFailureReason;
  inflectedBase?: string;
  cambridgeBlocked?: boolean;
}): string {
  const { targetSource, forceAI, hasMwKey, mwFailureReason, inflectedBase, cambridgeBlocked } = opts;

  if (targetSource === 'ai') {
    if (forceAI) {
      return inflectedBase
        ? `Gemini AI 深度解析（手動切換 AI 模式 · 偵測「${inflectedBase}」之變形）`
        : 'Gemini AI 深度解析（手動切換 AI 模式）';
    }
    if (!hasMwKey) {
      return inflectedBase
        ? `Gemini AI 智能解析（偵測為「${inflectedBase}」之變形）`
        : 'Gemini AI 智能解析';
    }
    const reasonPrefix = getMwFailureLabelPrefix(mwFailureReason);
    const suffix =
      mwFailureReason === 'not_found' || mwFailureReason === 'unsupported_input'
        ? 'AI 自動備援'
        : '已自動降級 AI';
    return inflectedBase
      ? `Gemini AI 智能解析（${reasonPrefix} · 偵測「${inflectedBase}」之變形）`
      : `Gemini AI 智能解析（${reasonPrefix} · ${suffix}）`;
  }

  // targetSource === 'dictionary'
  if (hasMwKey && mwFailureReason && mwFailureReason !== 'not_found' && mwFailureReason !== 'unsupported_input') {
    const reasonPrefix = getMwFailureLabelPrefix(mwFailureReason);
    if (cambridgeBlocked) {
      return `${reasonPrefix} · 劍橋官網防爬蟲攔截 (HTTP 403) · 雙語辭典備援 (Google Dictionary)`;
    }
    return `${reasonPrefix} · 雙語辭典備援 (Google Dictionary)`;
  }
  return cambridgeBlocked
    ? '劍橋官網防爬蟲攔截 (HTTP 403) · 已自動由雙語辭典備援'
    : '雙語辭典備援 (Google Dictionary)';
}
