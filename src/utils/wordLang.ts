import { Word } from '../types';

/**
 * Returns the primary definition to display based on the user's language setting.
 * When lang is 'en', returns English definition (defEn), falling back to Chinese definition (def).
 * When lang is 'zh', returns Chinese definition (def), falling back to English definition (defEn).
 */
export function getWordDisplayDef(
  word: { def?: string; defEn?: string } | Partial<Word> | undefined | null,
  lang: 'zh' | 'en' = 'zh'
): string {
  if (!word) return '';
  if (lang === 'en') {
    return (word.defEn && word.defEn.trim()) || (word.def && word.def.trim()) || '';
  }
  return (word.def && word.def.trim()) || (word.defEn && word.defEn.trim()) || '';
}

/**
 * Returns the secondary definition if available and distinct from the primary.
 * When lang is 'en', returns Chinese definition (def).
 * When lang is 'zh', returns English definition (defEn).
 */
export function getWordSecondaryDef(
  word: { def?: string; defEn?: string } | Partial<Word> | undefined | null,
  lang: 'zh' | 'en' = 'zh'
): string | undefined {
  if (!word) return undefined;
  const defZh = word.def?.trim();
  const defEn = word.defEn?.trim();

  if (lang === 'en') {
    // Only show secondary ZH if primary is actually EN (avoids duplicating ZH twice when defEn is empty!)
    if (defEn && defZh && defZh !== defEn) return defZh;
    return undefined;
  } else {
    if (defZh && defEn && defEn !== defZh) return defEn;
    return undefined;
  }
}

/**
 * POS-keyed realistic dictionary fallback distractors when user's vocabulary library
 * or filtered category does not have enough distinct words to form 4 options.
 */
export const SAFE_QUIZ_FALLBACK_DISTRACTORS: Record<'zh' | 'en', string[]> = {
  zh: [
    '協議；合約',
    '動機；誘因',
    '期限；截止日',
    '證據；根據',
    '評估；判斷',
    '維持；保養',
    '確認；證實',
    '延遲；耽擱',
    '明顯的；清楚的',
    '謹慎的；小心的',
    '短暫的；臨時的',
    '公平的；合理的'
  ],
  en: [
    'a formal agreement or contract between parties',
    'a reason or incentive for taking action',
    'the final date or time by which something is due',
    'facts or signs that help prove something is true',
    'to judge or determine the value or quality of something',
    'to keep something in good condition over time',
    'to establish the truth or correctness of something',
    'to make something happen later than planned',
    'easily seen, recognized, or understood',
    'taking care to avoid danger or mistakes',
    'lasting for only a limited period of time',
    'fair, reasonable, and based on good judgment'
  ]
};

const POS_FALLBACK_BANK: Record<string, Record<'zh' | 'en', string[]>> = {
  'n.': {
    zh: ['協議；合約', '動機；誘因', '期限；截止日', '證據；根據', '資源；物資', '影響；後果'],
    en: [
      'a formal agreement or contract between parties',
      'a reason or incentive for taking action',
      'the final date by which something must be completed',
      'facts or information indicating whether something is true',
      'a supply of materials or support that can be used',
      'an effect or result of an action or condition'
    ]
  },
  'v.': {
    zh: ['評估；判斷', '維持；保持', '確認；證實', '延遲；耽擱', '拒絕；回絕', '促進；推動'],
    en: [
      'to judge or determine the value or quality of something',
      'to keep something in good condition over time',
      'to establish the truth or correctness of something',
      'to postpone or make something happen later than planned',
      'to refuse to accept or consider something',
      'to encourage or help something progress'
    ]
  },
  'adj.': {
    zh: ['明顯的；清楚的', '謹慎的；小心的', '短暫的；臨時的', '公平的；合理的', '嚴格的；嚴密的', '複雜的；繁複的'],
    en: [
      'easily seen, recognized, or understood',
      'taking care to avoid danger or mistakes',
      'lasting for only a limited period of time',
      'fair, reasonable, and based on good judgment',
      'demanding exact compliance with rules',
      'consisting of many interconnected parts'
    ]
  },
  'adv.': {
    zh: ['明顯地；顯著地', '謹慎地；小心地', '暫時地；臨時地', '頻繁地；經常地', '逐漸地；逐步地', '刻意地；故意地'],
    en: [
      'in a way that is easy to notice or understand',
      'with great attention to avoiding risk or error',
      'for a limited period rather than permanently',
      'happening regularly or many times',
      'slowly and steadily over a period of time',
      'done consciously and on purpose'
    ]
  },
  'phr.': {
    zh: ['提出建議', '達成共識', '採取行動', '負責處理', '保持聯繫', '妥善安排'],
    en: [
      'to put forward a suggestion or plan',
      'to reach mutual agreement among participants',
      'to take practical steps toward a goal',
      'to take responsibility for handling something',
      'to stay in communication over time',
      'to organize details in advance'
    ]
  }
};

/**
 * Normalizes text for definition comparison (lowercased, trimmed, stripped of punctuation).
 */
export function normalizeDefComparison(str: string): string {
  return str
    .toLowerCase()
    .trim()
    .replace(/[，,。.;；、/\\()[\]{}'"`~!?？！：:【】「」『』]+/g, '')
    .trim();
}

/**
 * Gathers all registered definition phrases for a given target word across all entries
 * sharing the same term (case-insensitive, trimmed).
 */
export function getAllRegisteredDefsForWord(
  targetWord: Word,
  allWords: Word[],
  lang: 'zh' | 'en' = 'zh'
): {
  sameTermEntries: Word[];
  forbiddenDefs: Set<string>;
  forbiddenNormalizedDefs: Set<string>;
} {
  const normTerm = targetWord.term.trim().toLowerCase();
  const sameTermEntries = allWords.filter(
    (w) => w.term.trim().toLowerCase() === normTerm
  );

  const forbiddenDefs = new Set<string>();
  const forbiddenNormalizedDefs = new Set<string>();

  const addDef = (raw?: string) => {
    if (!raw) return;
    const trimmed = raw.trim().toLowerCase();
    if (!trimmed) return;
    forbiddenDefs.add(trimmed);
    const norm = normalizeDefComparison(trimmed);
    if (norm) forbiddenNormalizedDefs.add(norm);

    // Split multi-part definitions (e.g., "預訂；預約" -> "預訂", "預約")
    const parts = trimmed.split(/[；;、,/，\n]+/);
    parts.forEach((p) => {
      const pt = p.trim().toLowerCase();
      if (pt.length >= 2) {
        forbiddenDefs.add(pt);
        const normPt = normalizeDefComparison(pt);
        if (normPt) forbiddenNormalizedDefs.add(normPt);
      }
    });
  };

  sameTermEntries.forEach((entry) => {
    addDef(entry.def);
    addDef(entry.defEn);
    addDef(getWordDisplayDef(entry, lang));
    addDef(getWordSecondaryDef(entry, lang));
  });

  return { sameTermEntries, forbiddenDefs, forbiddenNormalizedDefs };
}

/**
 * Checks if a candidate distractor definition conflicts with or substantially overlaps
 * with any of the target word's registered definitions.
 */
export function isDefConflictingWithTarget(
  candidateText: string,
  forbiddenDefs: Set<string>,
  forbiddenNormalizedDefs: Set<string>
): boolean {
  if (!candidateText || !candidateText.trim()) return true;
  const clean = candidateText.trim().toLowerCase();
  if (forbiddenDefs.has(clean)) return true;

  const norm = normalizeDefComparison(clean);
  if (norm && forbiddenNormalizedDefs.has(norm)) return true;

  for (const f of forbiddenNormalizedDefs) {
    if (f.length >= 2 && norm.length >= 2) {
      if (norm === f || norm.includes(f) || f.includes(norm)) {
        return true;
      }
    }
  }
  return false;
}

export interface SafeQuizOptionsResult {
  options: string[];
  correctOptionIndex: number;
  acceptableOptionIndices: number[];
  sameTermEntries: Word[];
}

/**
 * Generates 4 strictly non-overlapping multiple-choice options for a target word.
 * - Guarantees that distractors NEVER include any of the target word's definitions in the library.
 * - Guarantees that all 4 options are distinct and unique.
 * - Uses curated safe fallbacks if candidate pool is too small.
 */
export function generateSafeQuizOptions(
  targetWord: Word,
  allWords: Word[],
  lang: 'zh' | 'en' = 'zh'
): SafeQuizOptionsResult {
  const { sameTermEntries, forbiddenDefs, forbiddenNormalizedDefs } =
    getAllRegisteredDefsForWord(targetWord, allWords, lang);

  const targetDef = getWordDisplayDef(targetWord, lang);
  const normTerm = targetWord.term.trim().toLowerCase();

  const chosenDistractors: string[] = [];
  const seenOptionTexts = new Set<string>();
  seenOptionTexts.add(normalizeDefComparison(targetDef));

  // 1. Prioritize same-POS words from the library, then other-POS words
  const targetPos = (targetWord.pos || 'other').toLowerCase().trim();
  const samePosCandidates = allWords
    .filter((w) => (w.pos || 'other').toLowerCase().trim() === targetPos)
    .sort(() => Math.random() - 0.5);
  const otherPosCandidates = allWords
    .filter((w) => (w.pos || 'other').toLowerCase().trim() !== targetPos)
    .sort(() => Math.random() - 0.5);
  const shuffledCandidates = [...samePosCandidates, ...otherPosCandidates];

  for (const candidate of shuffledCandidates) {
    if (candidate.term.trim().toLowerCase() === normTerm) continue;
    const candDef = getWordDisplayDef(candidate, lang);
    if (!candDef || !candDef.trim()) continue;

    const normCandDef = normalizeDefComparison(candDef);
    if (seenOptionTexts.has(normCandDef)) continue;

    if (isDefConflictingWithTarget(candDef, forbiddenDefs, forbiddenNormalizedDefs)) {
      continue;
    }

    seenOptionTexts.add(normCandDef);
    chosenDistractors.push(candDef);
    if (chosenDistractors.length >= 3) break;
  }

  // 2. POS-aware realistic dictionary fallbacks if library has fewer than 4 distinct words
  const posBucket = POS_FALLBACK_BANK[targetPos]?.[lang];
  const fallbackList = posBucket && posBucket.length >= 3
    ? posBucket
    : SAFE_QUIZ_FALLBACK_DISTRACTORS[lang] || SAFE_QUIZ_FALLBACK_DISTRACTORS.zh;
  const shuffledFallbacks = [...fallbackList].sort(() => Math.random() - 0.5);

  for (const fb of shuffledFallbacks) {
    if (chosenDistractors.length >= 3) break;
    const normFb = normalizeDefComparison(fb);
    if (seenOptionTexts.has(normFb)) continue;
    if (isDefConflictingWithTarget(fb, forbiddenDefs, forbiddenNormalizedDefs)) continue;

    seenOptionTexts.add(normFb);
    chosenDistractors.push(fb);
  }

  // 3. Assemble and shuffle all options
  const allOptions = [targetDef, ...chosenDistractors].sort(() => Math.random() - 0.5);
  const correctOptionIndex = allOptions.indexOf(targetDef);

  // 4. Determine acceptable option indices (in case any option matches an entry of this word)
  const acceptableOptionIndices: number[] = [];
  allOptions.forEach((opt, idx) => {
    if (idx === correctOptionIndex) {
      acceptableOptionIndices.push(idx);
    } else {
      const normOpt = normalizeDefComparison(opt);
      if (normOpt && forbiddenNormalizedDefs.has(normOpt)) {
        acceptableOptionIndices.push(idx);
      }
    }
  });

  return {
    options: allOptions,
    correctOptionIndex,
    acceptableOptionIndices,
    sameTermEntries
  };
}

/**
 * Checks if a chosen option matches ANY recorded definition of the target word in library.
 * Returns the matching Word entry if found, or null otherwise.
 */
export function checkPolysemyAnswerMatch(
  targetWord: Word,
  userSelectedText: string,
  allWords: Word[],
  lang: 'zh' | 'en' = 'zh'
): Word | null {
  if (!userSelectedText || !userSelectedText.trim()) return null;
  const normUser = normalizeDefComparison(userSelectedText);
  if (!normUser) return null;

  const normTerm = targetWord.term.trim().toLowerCase();
  const sameTermEntries = allWords.filter(
    (w) => w.term.trim().toLowerCase() === normTerm
  );

  for (const entry of sameTermEntries) {
    const disp = normalizeDefComparison(getWordDisplayDef(entry, lang));
    const rawDef = normalizeDefComparison(entry.def || '');
    const rawEn = normalizeDefComparison(entry.defEn || '');

    if (
      normUser === disp ||
      normUser === rawDef ||
      (rawEn && normUser === rawEn) ||
      (rawDef.length >= 2 && (normUser.includes(rawDef) || rawDef.includes(normUser)))
    ) {
      return entry;
    }
  }

  return null;
}
