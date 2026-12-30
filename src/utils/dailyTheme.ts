import type { DailyDoodleId, WashiVariant } from '../components/ui/JournalDecor';

export interface DailyNotebookQuote {
  textEn: string;
  textZh: string;
  author: string;
}

export interface DailyHandwrittenNote {
  en: string;
  zh: string;
}

export interface DailyHomeTheme {
  quoteIndex: number;
  doodleId: DailyDoodleId;
  washiVariant: WashiVariant;
  washiRotateClass: string;
  noteIndex: number;
}

export interface DailyPageDecor {
  washiVariant: WashiVariant;
  altWashiVariant: WashiVariant;
  washiRotateClass: string;
  altWashiRotateClass: string;
  doodleId: DailyDoodleId;
}

export const DAILY_DOODLE_IDS: readonly DailyDoodleId[] = [
  'coffee',
  'fountainPen',
  'teaBookmark',
  'pottedPlant',
  'studyLamp',
  'openNotebook',
  'starHourglass'
];

export const WASHI_VARIANTS: readonly WashiVariant[] = [
  'terracotta',
  'sage',
  'wheat',
  'mist'
];

export const WASHI_ROTATE_CLASSES: readonly string[] = [
  '-rotate-3',
  '-rotate-2',
  '-rotate-1',
  'rotate-1',
  'rotate-2',
  'rotate-3'
];

export const DAILY_NOTEBOOK_QUOTES: readonly DailyNotebookQuote[] = [
  {
    textEn: 'Words are the most powerful drug used by mankind.',
    textZh: '文字是人類所使用最強大的力量。',
    author: 'Rudyard Kipling'
  },
  {
    textEn: 'One language sets you in a corridor for life. Two languages open every door along the way.',
    textZh: '一種語言帶你走進人生走廊，兩種語言為你開啟沿途每一扇門。',
    author: 'Frank Smith'
  },
  {
    textEn: 'The limits of my language mean the limits of my world.',
    textZh: '我的語言之界限，即是我的世界之界限。',
    author: 'Ludwig Wittgenstein'
  },
  {
    textEn: 'Continuous improvement is better than delayed perfection.',
    textZh: '持續不斷的改進，勝過遲到的完美。',
    author: 'Mark Twain'
  },
  {
    textEn: 'The roots of education are bitter, but the fruit is sweet.',
    textZh: '教育的根是苦的，但其果實是甜美的。',
    author: 'Aristotle'
  },
  {
    textEn: 'Small daily improvements over time lead to stunning results.',
    textZh: '每天微小的進步，時間久了終將帶來驚人成果。',
    author: 'Robin Sharma'
  },
  {
    textEn: 'Knowledge has to be improved, challenged, and increased constantly.',
    textZh: '知識必須不斷被檢驗、挑戰並持續累積。',
    author: 'Peter Drucker'
  },
  {
    textEn: 'It does not matter how slowly you go as long as you do not stop.',
    textZh: '走得多慢不重要，只要你沒有停下腳步。',
    author: 'Confucius'
  },
  {
    textEn: 'Action is the foundational key to all success.',
    textZh: '行動是一切成功的根本關鍵。',
    author: 'Pablo Picasso'
  },
  {
    textEn: 'Success is the sum of small efforts, repeated day in and day out.',
    textZh: '成功是日復一日微小努力的總和。',
    author: 'Robert Collier'
  },
  {
    textEn: 'To have another language is to possess a second soul.',
    textZh: '學會另一種語言，就像擁有第二個靈魂。',
    author: 'Charlemagne'
  },
  {
    textEn: 'Language is the road map of a culture.',
    textZh: '語言是一份文化的地圖。',
    author: 'Rita Mae Brown'
  },
  {
    textEn: 'A different language is a different vision of life.',
    textZh: '不同的語言，意味著觀看人生的不同視角。',
    author: 'Federico Fellini'
  },
  {
    textEn: 'Practice puts brains in your muscles.',
    textZh: '反覆練習，讓知識真正成為直覺。',
    author: 'Sam Snead'
  },
  {
    textEn: 'Consistency turns ordinary effort into quiet mastery.',
    textZh: '持續，會把平凡的努力沉澱成真正的掌握。',
    author: 'VocabMin Notes'
  },
  {
    textEn: 'Read a little every day, and curiosity will carry the rest.',
    textZh: '每天讀一點點，剩下的交給好奇心帶路。',
    author: 'VocabMin Notes'
  },
  {
    textEn: 'You do not need ten hours; you need ten honest minutes.',
    textZh: '不需要十小時，只需要誠實專注的十分鐘。',
    author: 'VocabMin Notes'
  },
  {
    textEn: 'Every forgotten word remembered once more grows deeper roots.',
    textZh: '每個忘記後再次想起的單字，都會把根扎得更深。',
    author: 'VocabMin Notes'
  }
];

export const DAILY_HANDWRITTEN_NOTES: readonly DailyHandwrittenNote[] = [
  { en: 'small words, daily.', zh: '每天幾個字就好' },
  { en: 'unhurried focus', zh: '慢慢來，比較快' },
  { en: 'one page at a time', zh: '一次一頁，剛剛好' },
  { en: 'quiet progress', zh: '安靜地累積實力' },
  { en: 'curiosity first', zh: '保持好奇心' },
  { en: 'sip, read, keep', zh: '喝口茶，記個字' },
  { en: 'gentle repetition', zh: '溫柔地重複記憶' },
  { en: 'words worth keeping', zh: '記下值得留住的詞' },
  { en: 'fresh ink today', zh: '今日新筆記' },
  { en: 'light & steady', zh: '輕盈而穩定' },
  { en: 'collect the nuance', zh: '收藏細微語感' },
  { en: 'trust the rhythm', zh: '相信你的節奏' },
  { en: 'a calm study nook', zh: '專屬你的靜心書桌' },
  { en: 'read what sparks you', zh: '讀你感興趣的故事' },
  { en: 'five words count', zh: '記五個字也算數' },
  { en: 'notice the phrasing', zh: '留意道地的說法' },
  { en: 'warm paper, clear mind', zh: '暖紙手帳，清晰思緒' },
  { en: 'show up gently', zh: '今天也來翻一頁吧' }
];

/**
 * Deterministic djb2 hash for a local date string (YYYY-MM-DD).
 * Stable across reloads within the same day; automatically rotates at local midnight.
 */
export function hashDateString(dateStr: string): number {
  let hash = 5381;
  for (let i = 0; i < dateStr.length; i++) {
    hash = ((hash << 5) + hash + dateStr.charCodeAt(i)) >>> 0;
  }
  return hash >>> 0;
}

export function getDailyHomeTheme(dateStr: string): DailyHomeTheme {
  const h1 = hashDateString(`q:${dateStr}`);
  const h2 = hashDateString(`d:${dateStr}`);
  const h3 = hashDateString(`w:${dateStr}`);
  const h4 = hashDateString(`r:${dateStr}`);
  const h5 = hashDateString(`n:${dateStr}`);

  return {
    quoteIndex: h1 % DAILY_NOTEBOOK_QUOTES.length,
    doodleId: DAILY_DOODLE_IDS[h2 % DAILY_DOODLE_IDS.length],
    washiVariant: WASHI_VARIANTS[h3 % WASHI_VARIANTS.length],
    washiRotateClass: WASHI_ROTATE_CLASSES[h4 % WASHI_ROTATE_CLASSES.length],
    noteIndex: h5 % DAILY_HANDWRITTEN_NOTES.length
  };
}

/**
 * Deterministic daily page-level journal decor rotation.
 * Guarantees two distinct washi tape colors & rotation angles per page/day.
 */
export function getDailyPageDecor(dateStr: string, pageKey: string): DailyPageDecor {
  const hw = hashDateString(`pw:${pageKey}:${dateStr}`);
  const hwAlt = hashDateString(`pwa:${pageKey}:${dateStr}`);
  const hr = hashDateString(`pr:${pageKey}:${dateStr}`);
  const hrAlt = hashDateString(`pra:${pageKey}:${dateStr}`);
  const hd = hashDateString(`pd:${pageKey}:${dateStr}`);

  const wIdx = hw % WASHI_VARIANTS.length;
  const altWIdx = (wIdx + 1 + (hwAlt % (WASHI_VARIANTS.length - 1))) % WASHI_VARIANTS.length;

  const rIdx = hr % WASHI_ROTATE_CLASSES.length;
  const altRIdx =
    (rIdx + 1 + (hrAlt % (WASHI_ROTATE_CLASSES.length - 1))) % WASHI_ROTATE_CLASSES.length;

  return {
    washiVariant: WASHI_VARIANTS[wIdx],
    altWashiVariant: WASHI_VARIANTS[altWIdx],
    washiRotateClass: WASHI_ROTATE_CLASSES[rIdx],
    altWashiRotateClass: WASHI_ROTATE_CLASSES[altRIdx],
    doodleId: DAILY_DOODLE_IDS[hd % DAILY_DOODLE_IDS.length]
  };
}
