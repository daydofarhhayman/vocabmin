import { normalizePos } from './pos';

/**
 * Normalizes a Chinese/short definition string for duplicate comparison.
 * Strips whitespace, punctuation, and bracket characters while PRESERVING
 * disambiguating text inside parentheses (e.g. "蘋果（公司）" vs "蘋果（水果）").
 */
export function normalizeDefKey(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .toLowerCase()
    .trim()
    .replace(/[\s；;、,，。.!！?？:：'"""''（）()\[\]【】\-—_~·]+/g, '');
}

/**
 * Splits a multi-sense Chinese definition into normalized tokens (length >= 2).
 * Preserves parenthetical disambiguator text inside tokens.
 */
export function splitDefTokens(raw?: string | null): string[] {
  if (!raw) return [];
  return String(raw)
    .split(/[；;、,，/]+/)
    .map((part) => normalizeDefKey(part))
    .filter((token) => token.length >= 2);
}

/**
 * Determines whether a candidate meaning is semantically equivalent to an existing entry.
 * Shared across WordDetailModal ("Explore more meanings") and App.tsx ("handleAddWords").
 *
 * Design guarantees:
 * - Cross-POS exact matches are allowed (returns false), e.g., n. "記錄" vs v. "記錄".
 * - Two 'other' POS entries only match on exact normalized text (no aggressive fuzzy collision).
 * - Substring match requires minLength >= 4 and minLen / maxLen >= 0.6.
 * - Token overlap requires all candidate tokens covered OR Jaccard >= 0.6.
 */
export function isSameMeaning(
  candidate: { pos?: string; def: string; defEn?: string },
  existing: { pos?: string; def: string; defEn?: string }
): boolean {
  const candPos = normalizePos(candidate.pos);
  const existPos = normalizePos(existing.pos);
  if (candPos !== existPos) return false;

  const normDef = normalizeDefKey(candidate.def);
  const existDef = normalizeDefKey(existing.def);

  if (normDef && existDef && normDef === existDef) return true;

  // 'other' is a catch-all bucket; avoid fuzzy-colliding unrelated entries
  if (candPos === 'other') {
    const candEn = normalizeDefKey(candidate.defEn);
    const existEn = normalizeDefKey(existing.defEn);
    return Boolean(candEn && existEn && candEn.length >= 10 && existEn.length >= 10 && candEn === existEn);
  }

  if (normDef && existDef) {
    const minLen = Math.min(normDef.length, existDef.length);
    const maxLen = Math.max(normDef.length, existDef.length);
    if (minLen >= 4 && maxLen > 0 && minLen / maxLen >= 0.6) {
      if (existDef.includes(normDef) || normDef.includes(existDef)) {
        return true;
      }
    }
  }

  const candTokens = splitDefTokens(candidate.def);
  const existTokens = splitDefTokens(existing.def);
  if (candTokens.length > 0 && existTokens.length > 0) {
    const candSet = new Set(candTokens);
    const existSet = new Set(existTokens);
    let intersection = 0;
    for (const token of candSet) {
      if (existSet.has(token)) intersection++;
    }
    if (intersection === candSet.size) return true;
    const union = candSet.size + existSet.size - intersection;
    if (union > 0 && intersection / union >= 0.6) return true;
  }

  const candEn = normalizeDefKey(candidate.defEn);
  const existEn = normalizeDefKey(existing.defEn);
  if (candEn && existEn && candEn.length >= 10 && existEn.length >= 10 && candEn === existEn) {
    return true;
  }

  return false;
}
