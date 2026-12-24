import { Word } from '../types';
import { getWordDisplayDef, SAFE_QUIZ_FALLBACK_DISTRACTORS, normalizeDefComparison, getAllRegisteredDefsForWord, isDefConflictingWithTarget } from './wordLang';

export type StructuredOptionRef =
  | { kind: 'word'; wordId: string; term: string; isCorrect: boolean }
  | { kind: 'fallback'; fallbackIdx: number; isCorrect: false };

export interface StructuredQuizOptions {
  refs: StructuredOptionRef[];
  correctOptionIndex: number;
}

/**
 * Generates stable, language-agnostic option references for MCQ questions (fixes I2!).
 * Switching settings.lang between 'zh' and 'en' re-projects display strings via
 * projectStructuredOptions() WITHOUT reshuffling or losing answered state.
 */
export function buildStructuredQuizOptions(
  targetWord: Word,
  allWords: Word[]
): StructuredQuizOptions {
  const { forbiddenDefs, forbiddenNormalizedDefs } = getAllRegisteredDefsForWord(targetWord, allWords, 'zh');
  const { forbiddenDefs: fbEn, forbiddenNormalizedDefs: fbnEn } = getAllRegisteredDefsForWord(targetWord, allWords, 'en');
  fbEn.forEach((d) => forbiddenDefs.add(d));
  fbnEn.forEach((d) => forbiddenNormalizedDefs.add(d));

  const normTerm = targetWord.term.trim().toLowerCase();
  const targetPos = (targetWord.pos || 'other').toLowerCase().trim();

  const seenZh = new Set<string>([normalizeDefComparison(getWordDisplayDef(targetWord, 'zh'))]);
  const seenEn = new Set<string>([normalizeDefComparison(getWordDisplayDef(targetWord, 'en'))]);

  const distractors: StructuredOptionRef[] = [];

  const samePos = allWords
    .filter((w) => (w.pos || 'other').toLowerCase().trim() === targetPos)
    .sort(() => Math.random() - 0.5);
  const otherPos = allWords
    .filter((w) => (w.pos || 'other').toLowerCase().trim() !== targetPos)
    .sort(() => Math.random() - 0.5);

  for (const cand of [...samePos, ...otherPos]) {
    if (distractors.length >= 3) break;
    if (cand.term.trim().toLowerCase() === normTerm) continue;
    const defZh = getWordDisplayDef(cand, 'zh');
    const defEn = getWordDisplayDef(cand, 'en');
    if (!defZh && !defEn) continue;
    const nz = normalizeDefComparison(defZh);
    const ne = normalizeDefComparison(defEn);
    if ((nz && seenZh.has(nz)) || (ne && seenEn.has(ne))) continue;
    if (isDefConflictingWithTarget(defZh, forbiddenDefs, forbiddenNormalizedDefs)) continue;
    if (ne && isDefConflictingWithTarget(defEn, forbiddenDefs, forbiddenNormalizedDefs)) continue;

    if (nz) seenZh.add(nz);
    if (ne) seenEn.add(ne);
    distractors.push({ kind: 'word', wordId: cand.id, term: cand.term, isCorrect: false });
  }

  // Fallback indices from SAFE_QUIZ_FALLBACK_DISTRACTORS (aligned between zh and en!)
  const fbCount = Math.min(SAFE_QUIZ_FALLBACK_DISTRACTORS.zh.length, SAFE_QUIZ_FALLBACK_DISTRACTORS.en.length);
  const indices = Array.from({ length: fbCount }, (_, i) => i).sort(() => Math.random() - 0.5);
  for (const idx of indices) {
    if (distractors.length >= 3) break;
    const zh = SAFE_QUIZ_FALLBACK_DISTRACTORS.zh[idx];
    const en = SAFE_QUIZ_FALLBACK_DISTRACTORS.en[idx];
    const nz = normalizeDefComparison(zh);
    const ne = normalizeDefComparison(en);
    if (seenZh.has(nz) || seenEn.has(ne)) continue;
    if (isDefConflictingWithTarget(zh, forbiddenDefs, forbiddenNormalizedDefs)) continue;
    seenZh.add(nz);
    seenEn.add(ne);
    distractors.push({ kind: 'fallback', fallbackIdx: idx, isCorrect: false });
  }

  const allRefs: StructuredOptionRef[] = (
    [
      { kind: 'word' as const, wordId: targetWord.id, term: targetWord.term, isCorrect: true },
      ...distractors
    ] as StructuredOptionRef[]
  ).sort(() => Math.random() - 0.5);

  const correctOptionIndex = allRefs.findIndex((r) => r.isCorrect);
  return { refs: allRefs, correctOptionIndex };
}

/**
 * Projects structured option refs into localized strings in the active language.
 * Preserves exact order & correctOptionIndex when switching zh <-> en live!
 */
export function projectStructuredOptions(
  refs: StructuredOptionRef[],
  wordsById: Map<string, Word>,
  lang: 'zh' | 'en'
): string[] {
  return refs.map((ref) => {
    if (ref.kind === 'word') {
      const w = wordsById.get(ref.wordId);
      if (w) return getWordDisplayDef(w, lang);
      return ref.term;
    }
    const list = SAFE_QUIZ_FALLBACK_DISTRACTORS[lang] || SAFE_QUIZ_FALLBACK_DISTRACTORS.zh;
    return list[ref.fallbackIdx] || list[0] || '';
  });
}
