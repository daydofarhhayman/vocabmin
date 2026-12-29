import { Article, DailyStats, Word } from '../types';
import { getLocalDateString } from '../services/storage';

export interface ActivityTrendPoint {
  dateStr: string;
  shortLabel: string;
  added: number;
  reviewed: number;
  quizzes: number;
  total: number;
}

export interface CategoryMasteryItem {
  name: string;
  isUncategorized: boolean;
  total: number;
  mastered: number;
  familiarOrMastered: number;
  masteryPct: number;
  dueCount: number;
}

export interface ProgressOverview {
  totalUnique: number;
  todayAdded: number;
  todayReviewed: number;
  todayQuizzes: number;
  masteredCount: number;
  masteryRate: number;
  masteryCounts: [number, number, number, number];
  dueToday: number;
  dueNext7Days: number;
  currentStreak: number;
  longestStreak: number;
  totalActiveDays: number;
  readArticlesCount: number;
  totalArticlesCount: number;
  estimatedReadMinutes: number;
  savedWordsFromArticles: number;
  categoryRankings: CategoryMasteryItem[];
}

export function getActivityTrend(
  dailyStats: DailyStats | undefined,
  days: 14 | 30,
  nowDate: Date = new Date()
): ActivityTrendPoint[] {
  const safeStats = dailyStats || {};
  const result: ActivityTrendPoint[] = [];
  const base = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());

  for (let offset = days - 1; offset >= 0; offset--) {
    const d = new Date(base);
    d.setDate(base.getDate() - offset);
    const dateStr = getLocalDateString(d);
    const st = safeStats[dateStr];
    const added = Math.max(0, Number(st?.added) || 0);
    const reviewed = Math.max(0, Number(st?.reviewed) || 0);
    const quizzes = Math.max(0, Number(st?.quizzes) || 0);
    result.push({
      dateStr,
      shortLabel: `${d.getMonth() + 1}/${d.getDate()}`,
      added,
      reviewed,
      quizzes,
      total: added + reviewed + quizzes
    });
  }
  return result;
}

function computeLongestStreak(dailyStats: DailyStats | undefined): {
  longestStreak: number;
  totalActiveDays: number;
} {
  if (!dailyStats) return { longestStreak: 0, totalActiveDays: 0 };

  const activeDayNums: number[] = [];
  for (const [dateStr, st] of Object.entries(dailyStats)) {
    if (!st) continue;
    const total = (Number(st.added) || 0) + (Number(st.reviewed) || 0) + (Number(st.quizzes) || 0);
    if (total <= 0) continue;
    const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) continue;
    const utcDay = Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000);
    activeDayNums.push(utcDay);
  }

  if (activeDayNums.length === 0) return { longestStreak: 0, totalActiveDays: 0 };
  const sorted = Array.from(new Set(activeDayNums)).sort((a, b) => a - b);

  let longest = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === sorted[i - 1] + 1) {
      run++;
      if (run > longest) longest = run;
    } else {
      run = 1;
    }
  }
  return { longestStreak: longest, totalActiveDays: sorted.length };
}

function computeCurrentStreak(dailyStats: DailyStats | undefined, nowDate: Date = new Date()): number {
  if (!dailyStats) return 0;
  let streak = 0;
  const d = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  for (let i = 0; i < 3650; i++) {
    const ds = getLocalDateString(d);
    const st = dailyStats[ds];
    const total = st
      ? (Number(st.added) || 0) + (Number(st.reviewed) || 0) + (Number(st.quizzes) || 0)
      : 0;
    if (total > 0) {
      streak++;
      d.setDate(d.getDate() - 1);
    } else if (i === 0) {
      d.setDate(d.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

export function computeProgressOverview(
  words: Word[],
  articles: Article[],
  dailyStats: DailyStats | undefined,
  customCategories: string[] = [],
  nowDate: Date = new Date()
): ProgressOverview {
  const nowMs = nowDate.getTime();
  const next7DaysMs = nowMs + 7 * 86400000;
  const startOfDay = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const startOfDayMs = startOfDay.getTime();

  // Deduplicate by lowercase term while tracking min mastery, earliest due, category, added today
  const termMap = new Map<
    string,
    { minLevel: number; minNextReview: number; category?: string; maxTs: number }
  >();

  for (const w of words) {
    const key = (w.term || '').trim().toLowerCase();
    if (!key) continue;
    const lvl = Math.min(3, Math.max(0, Number(w.level) || 0));
    const nextRev = Number(w.nextReview) || 0;
    const ts = Number(w.timestamp) || 0;
    const rawCat = (w.category || '').trim();
    const validCat =
      rawCat && rawCat !== '未分類' && rawCat.toLowerCase() !== 'uncategorized'
        ? rawCat
        : undefined;

    const existing = termMap.get(key);
    if (!existing) {
      termMap.set(key, { minLevel: lvl, minNextReview: nextRev, category: validCat, maxTs: ts });
    } else {
      if (lvl < existing.minLevel) existing.minLevel = lvl;
      if (nextRev < existing.minNextReview) existing.minNextReview = nextRev;
      if (!existing.category && validCat) existing.category = validCat;
      if (ts > existing.maxTs) existing.maxTs = ts;
    }
  }

  const masteryCounts: [number, number, number, number] = [0, 0, 0, 0];
  let dueToday = 0;
  let dueNext7Days = 0;
  let todayAddedFromWords = 0;

  const catAgg = new Map<
    string,
    { isUncategorized: boolean; total: number; mastered: number; familiarOrMastered: number; dueCount: number }
  >();

  // Include declared custom categories even if empty? Keep only categories with words so rankings stay focused.
  void customCategories;

  termMap.forEach((info) => {
    masteryCounts[info.minLevel]++;
    const isDueNow = info.minNextReview <= nowMs;
    if (isDueNow) dueToday++;
    else if (info.minNextReview <= next7DaysMs) dueNext7Days++;
    if (info.maxTs >= startOfDayMs) todayAddedFromWords++;

    const catKey = info.category || '未分類';
    const isUncat = !info.category;
    const entry = catAgg.get(catKey) || {
      isUncategorized: isUncat,
      total: 0,
      mastered: 0,
      familiarOrMastered: 0,
      dueCount: 0
    };
    entry.total++;
    if (info.minLevel >= 3) entry.mastered++;
    if (info.minLevel >= 2) entry.familiarOrMastered++;
    if (isDueNow) entry.dueCount++;
    catAgg.set(catKey, entry);
  });

  const totalUnique = termMap.size;
  const masteredCount = masteryCounts[3];
  const masteryRate = totalUnique > 0 ? Math.round((masteredCount / totalUnique) * 100) : 0;

  const todayStr = getLocalDateString(nowDate);
  const todayStat = dailyStats?.[todayStr];
  const todayAdded = Math.max(Number(todayStat?.added) || 0, todayAddedFromWords);
  const todayReviewed = Math.max(0, Number(todayStat?.reviewed) || 0);
  const todayQuizzes = Math.max(0, Number(todayStat?.quizzes) || 0);

  const currentStreak = computeCurrentStreak(dailyStats, nowDate);
  const { longestStreak, totalActiveDays } = computeLongestStreak(dailyStats);

  // Reading stats
  let readArticlesCount = 0;
  let estimatedReadMinutes = 0;
  const articleSavedTerms = new Set<string>();
  for (const art of articles) {
    if (!art) continue;
    if (art.isRead) readArticlesCount++;
    if (art.isRead || (art.lastReadTimestamp && art.lastReadTimestamp > 0)) {
      estimatedReadMinutes += Math.max(0, Number(art.readTimeMinutes) || 0);
    }
    if (Array.isArray(art.savedWordTerms)) {
      art.savedWordTerms.forEach((t) => {
        const clean = (t || '').trim().toLowerCase();
        if (clean) articleSavedTerms.add(clean);
      });
    }
  }

  // Sort weakest mastery first so user can prioritize review
  const categoryRankings: CategoryMasteryItem[] = Array.from(catAgg.entries())
    .map(([name, agg]) => ({
      name,
      isUncategorized: agg.isUncategorized,
      total: agg.total,
      mastered: agg.mastered,
      familiarOrMastered: agg.familiarOrMastered,
      masteryPct: agg.total > 0 ? Math.round((agg.familiarOrMastered / agg.total) * 100) : 0,
      dueCount: agg.dueCount
    }))
    .sort((a, b) => {
      if (a.masteryPct !== b.masteryPct) return a.masteryPct - b.masteryPct;
      if (a.dueCount !== b.dueCount) return b.dueCount - a.dueCount;
      return b.total - a.total;
    });

  return {
    totalUnique,
    todayAdded,
    todayReviewed,
    todayQuizzes,
    masteredCount,
    masteryRate,
    masteryCounts,
    dueToday,
    dueNext7Days,
    currentStreak,
    longestStreak,
    totalActiveDays,
    readArticlesCount,
    totalArticlesCount: articles.length,
    estimatedReadMinutes,
    savedWordsFromArticles: articleSavedTerms.size,
    categoryRankings
  };
}
