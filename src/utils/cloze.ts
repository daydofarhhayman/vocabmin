export interface ClozeData {
  clozeSentence: string;
  fullSentence: string;
  matchedForm: string;
  acceptableAnswers: string[];
}

const IRREGULAR_VERB_GROUPS: string[][] = [
  ['be', 'am', 'is', 'are', 'was', 'were', 'been'],
  ['make', 'made'],
  ['take', 'took', 'taken'],
  ['give', 'gave', 'given'],
  ['go', 'went', 'gone'],
  ['come', 'came'],
  ['see', 'saw', 'seen'],
  ['know', 'knew', 'known'],
  ['get', 'got', 'gotten'],
  ['find', 'found'],
  ['think', 'thought'],
  ['tell', 'told'],
  ['become', 'became'],
  ['show', 'showed', 'shown'],
  ['leave', 'left'],
  ['feel', 'felt'],
  ['bring', 'brought'],
  ['begin', 'began', 'begun'],
  ['keep', 'kept'],
  ['hold', 'held'],
  ['write', 'wrote', 'written'],
  ['stand', 'stood'],
  ['hear', 'heard'],
  ['mean', 'meant'],
  ['set', 'set'],
  ['meet', 'met'],
  ['run', 'ran'],
  ['pay', 'paid'],
  ['sit', 'sat'],
  ['speak', 'spoke', 'spoken'],
  ['lie', 'lay', 'lain'],
  ['lead', 'led'],
  ['read', 'read'],
  ['grow', 'grew', 'grown'],
  ['lose', 'lost'],
  ['fall', 'fell', 'fallen'],
  ['send', 'sent'],
  ['build', 'built'],
  ['understand', 'understood'],
  ['draw', 'drew', 'drawn'],
  ['break', 'broke', 'broken'],
  ['spend', 'spent'],
  ['cut', 'cut'],
  ['rise', 'rose', 'risen'],
  ['drive', 'drove', 'driven'],
  ['buy', 'bought'],
  ['wear', 'wore', 'worn'],
  ['choose', 'chose', 'chosen'],
  ['seek', 'sought'],
  ['teach', 'taught'],
  ['catch', 'caught'],
  ['fight', 'fought'],
  ['throw', 'threw', 'thrown'],
  ['win', 'won'],
  ['forget', 'forgot', 'forgotten'],
  ['sell', 'sold'],
  ['strike', 'struck'],
  ['hang', 'hung'],
  ['shake', 'shook', 'shaken'],
  ['shrink', 'shrank', 'shrunk'],
  ['sing', 'sang', 'sung'],
  ['sink', 'sank', 'sunk'],
  ['swim', 'swam', 'swum'],
  ['tear', 'tore', 'torn'],
  ['wake', 'woke', 'woken'],
  ['bear', 'bore', 'borne'],
  ['beat', 'beat', 'beaten'],
  ['bind', 'bound'],
  ['bite', 'bit', 'bitten'],
  ['bleed', 'bled'],
  ['blow', 'blew', 'blown'],
  ['breed', 'bred'],
  ['cling', 'clung'],
  ['creep', 'crept'],
  ['deal', 'dealt'],
  ['dig', 'dug'],
  ['feed', 'fed'],
  ['flee', 'fled'],
  ['fly', 'flew', 'flown'],
  ['forbid', 'forbade', 'forbidden'],
  ['forgive', 'forgave', 'forgiven'],
  ['freeze', 'froze', 'frozen'],
  ['grind', 'ground'],
  ['hide', 'hid', 'hidden'],
  ['kneel', 'knelt'],
  ['lay', 'laid'],
  ['lend', 'lent'],
  ['light', 'lit'],
  ['ride', 'rode', 'ridden'],
  ['ring', 'rang', 'rung'],
  ['shine', 'shone'],
  ['shoot', 'shot'],
  ['slide', 'slid'],
  ['spin', 'spun'],
  ['split', 'split'],
  ['spread', 'spread'],
  ['spring', 'sprang', 'sprung'],
  ['steal', 'stole', 'stolen'],
  ['stick', 'stuck'],
  ['sting', 'stung'],
  ['stink', 'stank', 'stunk'],
  ['swear', 'swore', 'sworn'],
  ['sweep', 'swept'],
  ['swell', 'swelled', 'swollen'],
  ['swing', 'swung'],
  ['weave', 'wove', 'woven'],
  ['weep', 'wept'],
  ['wind', 'wound'],
  ['withdraw', 'withdrew', 'withdrawn'],
  ['withhold', 'withheld'],
  ['withstand', 'withstood'],
  ['have', 'has', 'had'],
  ['do', 'does', 'did', 'done']
];

const IRREGULAR_MAP = new Map<string, string[]>();
for (const group of IRREGULAR_VERB_GROUPS) {
  for (const form of group) {
    const existing = IRREGULAR_MAP.get(form) || [];
    const merged = Array.from(new Set([...existing, ...group]));
    IRREGULAR_MAP.set(form, merged);
  }
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildSingleWordPatterns(rawWord: string): string[] {
  const lower = rawWord.trim().toLowerCase();
  if (!lower) return [];

  const candidates = new Set<string>([lower]);

  // Reverse-strip common stored inflection to catch base or alternate forms (e.g. concessions -> concession)
  const stems = new Set<string>([lower]);
  if (lower.length >= 5 && lower.endsWith('ies')) {
    stems.add(lower.slice(0, -3) + 'y');
  }
  if (lower.length >= 5 && lower.endsWith('ves')) {
    stems.add(lower.slice(0, -3) + 'f');
    stems.add(lower.slice(0, -3) + 'fe');
  }
  if (lower.length >= 5 && lower.endsWith('es')) {
    stems.add(lower.slice(0, -2));
  }
  if (lower.length >= 4 && lower.endsWith('s') && !lower.endsWith('ss')) {
    stems.add(lower.slice(0, -1));
  }
  if (lower.length >= 5 && lower.endsWith('ied')) {
    stems.add(lower.slice(0, -3) + 'y');
  }
  if (lower.length >= 5 && lower.endsWith('ed')) {
    stems.add(lower.slice(0, -2));
    stems.add(lower.slice(0, -1));
  }
  if (lower.length >= 6 && lower.endsWith('ing')) {
    const base = lower.slice(0, -3);
    stems.add(base);
    stems.add(base + 'e');
    if (base.length >= 2 && base[base.length - 1] === base[base.length - 2]) {
      stems.add(base.slice(0, -1));
    }
  }

  // Add irregular verb family forms
  for (const s of Array.from(stems)) {
    const irreg = IRREGULAR_MAP.get(s);
    if (irreg) {
      irreg.forEach((f) => {
        candidates.add(f);
        stems.add(f);
      });
    }
  }

  const patterns: string[] = [];
  for (const stem of stems) {
    if (!stem) continue;
    const esc = escapeRegExp(stem);
    // Exact or regular suffix
    patterns.push(`${esc}(?:s|es|ed|d|ing|en|er|est|ly)?`);

    // Silent -e drop (e.g. negotiate -> negotiating / negotiated / negotiates)
    if (stem.length >= 3 && stem.endsWith('e') && !stem.endsWith('ee')) {
      patterns.push(`${escapeRegExp(stem.slice(0, -1))}(?:ing|ed|es|er|est|s)`);
    }

    // Consonant + y -> ies / ied / ier / iest
    if (stem.length >= 3 && /[^aeiou]y$/.test(stem)) {
      patterns.push(`${escapeRegExp(stem.slice(0, -1))}(?:ies|ied|ier|iest|ily)`);
    }

    // -f / -fe -> -ves
    if (stem.length >= 3 && stem.endsWith('fe')) {
      patterns.push(`${escapeRegExp(stem.slice(0, -2))}ves`);
    } else if (stem.length >= 3 && stem.endsWith('f')) {
      patterns.push(`${escapeRegExp(stem.slice(0, -1))}ves`);
    }

    // Doubled final consonant for CVC endings (e.g. stop -> stopped / stopping)
    if (stem.length >= 3 && /[^aeiou][aeiou][bcdfghjklmnpqrstvwxz]$/.test(stem)) {
      const lastChar = stem[stem.length - 1];
      patterns.push(`${esc}${escapeRegExp(lastChar)}(?:ed|ing|er|est)`);
    }
  }

  for (const c of candidates) {
    patterns.push(escapeRegExp(c));
  }

  // Sort longer patterns first for greedy accuracy
  return Array.from(new Set(patterns)).sort((a, b) => b.length - a.length);
}

/**
 * Builds a global, case-insensitive, inflection-aware regex matching `term` in a sentence.
 */
export function buildClozeRegex(term: string): RegExp {
  const clean = (term || '').trim();
  if (!clean) return /$^/gi;

  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length > 1) {
    // Multi-word phrase: allow inflection on the first or last word
    const wordExprs = parts.map((part, idx) => {
      if (idx === 0 || idx === parts.length - 1) {
        return `(?:${buildSingleWordPatterns(part).join('|')})`;
      }
      return escapeRegExp(part);
    });
    return new RegExp(`\\b(${wordExprs.join('\\s+')})\\b`, 'gi');
  }

  const singlePatterns = buildSingleWordPatterns(parts[0]);
  return new RegExp(`\\b(${singlePatterns.join('|')})\\b`, 'gi');
}

function maskMatchedForm(matched: string): string {
  const trimmed = matched.trim();
  if (!trimmed) return '______';
  return trimmed
    .split(/(\s+)/)
    .map((segment) => {
      if (/^\s+$/.test(segment)) return segment;
      if (segment.length <= 1) return '_';
      return `${segment[0]}${'_'.repeat(segment.length - 1)}`;
    })
    .join('');
}

function getFallbackTemplate(pos: string | undefined, mask: string): string {
  switch ((pos || '').toLowerCase()) {
    case 'n.':
      return `The concept of ${mask} is essential in this context.`;
    case 'v.':
      return `To achieve this goal, we need to ${mask} effectively.`;
    case 'adj.':
      return `The final result was remarkably ${mask} and impressive.`;
    case 'adv.':
      return `She handled the situation ${mask} and professionally.`;
    case 'phr.':
      return `It is very useful to ${mask} in everyday English.`;
    default:
      return `Please notice how ${mask} is used in this sentence.`;
  }
}

/**
 * Generates leak-proof cloze sentence data, capturing the exact matched form in the sentence
 * and computing acceptable answers (both the stored base term and the inflected form).
 */
export function generateClozeData(word: { term: string; pos?: string; ex?: string }): ClozeData {
  const term = (word.term || '').trim();
  const rawSentence = (word.ex || '').trim();
  const regex = buildClozeRegex(term);

  if (rawSentence && term) {
    let matchedForm = '';
    const matchedForms: string[] = [];
    const clozeSentence = rawSentence.replace(regex, (match) => {
      if (!matchedForm) {
        matchedForm = match;
      }
      matchedForms.push(match.toLowerCase());
      return maskMatchedForm(match);
    });

    if (matchedForm) {
      const acceptableAnswers = Array.from(
        new Set([term.toLowerCase(), ...matchedForms].filter(Boolean))
      );
      return {
        clozeSentence,
        fullSentence: rawSentence,
        matchedForm,
        acceptableAnswers
      };
    }
  }

  // Leak-proof fallback: never show an unmasked original example sentence
  const safeMatchedForm = term || 'word';
  const fallbackMask = maskMatchedForm(safeMatchedForm);
  return {
    clozeSentence: getFallbackTemplate(word.pos, fallbackMask),
    fullSentence: getFallbackTemplate(word.pos, safeMatchedForm),
    matchedForm: safeMatchedForm,
    acceptableAnswers: term ? [term.toLowerCase()] : []
  };
}

/**
 * Grades a user's cloze answer against acceptable forms (case- and whitespace-insensitive).
 */
export function isClozeAnswerCorrect(input: string, acceptableAnswers: string[]): boolean {
  const cleanInput = (input || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!cleanInput) return false;
  return acceptableAnswers.some(
    (ans) => ans.trim().toLowerCase().replace(/\s+/g, ' ') === cleanInput
  );
}
