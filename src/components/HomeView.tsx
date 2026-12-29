import React, { useState, useMemo } from 'react';
import {
  Search,
  Plus,
  Play,
  BookOpen,
  Sparkles,
  Volume2,
  Star,
  MoreHorizontal,
  ArrowRight,
  Flame,
  Calendar,
  RefreshCw,
  Sun,
  Moon,
  Settings,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { User } from 'firebase/auth';
import { Word, DailyStats, AppSettings, ViewTab, Article } from '../types';
import { getLocalDateString } from '../services/storage';
import { speakWithSettings } from '../services/tts';
import { getWordDisplayDef } from '../utils/wordLang';
import { useI18n } from '../i18n';
import {
  buildCategoryMetas,
  getCategoryColor,
  loadLastCategory,
  saveLastCategory
} from '../utils/categoryHelpers';
import { HomeConfig } from '../utils/homeConfig';
import {
  Badge,
  EmptyState,
  WashiTape,
  BrushUnderline,
  BotanicalSprig,
  CoffeeDoodle,
  HandDrawnHeart,
  CurvedArrow
} from './ui';
import type { ActiveStudyQuestion } from './StudyHubView';

interface HomeViewProps {
  words: Word[];
  articles?: Article[];
  setTab: (tab: ViewTab) => void;
  onOpenAdd: (initialTerm?: string, category?: string) => void;
  onSelectWord: (word: Word) => void;
  settings: AppSettings;
  dueWordsCount: number;
  dailyStats?: DailyStats;
  onOpenCambridge?: (term: string) => void;
  user?: User | null;
  onStartAIChat?: (prompt: string) => void;
  onSendToDockedAI?: (prompt: string) => void;
  onToggleStarTerm?: (term: string) => void;
  onOpenSettings?: () => void;
  onUpdateSettings?: (patch: Partial<AppSettings>) => void;
  onAddWords?: (newWords: Partial<Word>[]) => void;
  onAddCategory?: (name: string) => void;
  homeConfig?: HomeConfig;
  onUpdateHomeConfig?: (newConfig: HomeConfig) => void;
  onStudyCategory?: (category: string) => void;
  onActiveStudyQuestionChange?: (q: ActiveStudyQuestion | null) => void;
  onRecordQuizActivity?: () => void;
  showProgress?: boolean;
  onToggleProgress?: () => void;
}

const QUOTE_KEYS = [
  { text: 'home.quote_0_text', author: 'home.quote_0_author' },
  { text: 'home.quote_1_text', author: 'home.quote_1_author' },
  { text: 'home.quote_2_text', author: 'home.quote_2_author' }
] as const;

export const HomeView: React.FC<HomeViewProps> = ({
  words,
  setTab,
  onOpenAdd,
  onSelectWord,
  settings,
  dueWordsCount,
  dailyStats,
  user,
  onStartAIChat,
  onSendToDockedAI,
  onToggleStarTerm,
  onOpenSettings,
  onUpdateSettings,
  onAddCategory,
  homeConfig,
  onUpdateHomeConfig,
  onStudyCategory,
  showProgress: controlledShowProgress,
  onToggleProgress
}) => {
  const { t, lang, formatDate } = useI18n();
  const [query, setQuery] = useState('');
  const [localShowProgress, setLocalShowProgress] = useState(false);
  const [recentCatFilter, setRecentCatFilter] = useState<string>('all');
  const [searchNotice, setSearchNotice] = useState<string | null>(null);
  const [createdStarterCat, setCreatedStarterCat] = useState<string | null>(null);
  const [quoteIdx, setQuoteIdx] = useState(0);

  const showProgress =
    controlledShowProgress !== undefined ? controlledShowProgress : localShowProgress;
  const toggleProgress = () => {
    if (onToggleProgress) onToggleProgress();
    else setLocalShowProgress((v) => !v);
  };

  const uid = user?.uid;
  const activeCaptureCat = loadLastCategory(uid);

  const todayStr = getLocalDateString();
  const todayStat = dailyStats?.[todayStr] || { added: 0, reviewed: 0, quizzes: 0 };
  const dailyGoalTarget = homeConfig?.dailyGoalTarget ?? 15;
  const dailyDone = (todayStat.reviewed || 0) + (todayStat.added || 0);

  // Greeting by local hour (4 periods incl. late night 23–04)
  const greeting = useMemo(() => {
    const h = new Date().getHours();
    if (h >= 5 && h < 12) return t('home.greeting_morning');
    if (h >= 12 && h < 18) return t('home.greeting_afternoon');
    if (h >= 18 && h < 23) return t('home.greeting_evening');
    return t('home.greeting_late_night');
  }, [t]);

  const dateLabel = useMemo(
    () => formatDate(new Date(), { weekday: 'long', month: 'long', day: 'numeric' }),
    [formatDate]
  );

  const weekdayStudyNote = useMemo(() => {
    const dayKey = `home.weekday_${new Date().getDay()}` as any;
    return t('home.study_note_weekday', { day: t(dayKey) });
  }, [t]);

  // Real unique-term stats
  const { metas, totalUnique } = useMemo(
    () => buildCategoryMetas(settings.customCategories ?? [], words),
    [settings.customCategories, words]
  );

  const dueTermsList = useMemo(() => {
    const now = Date.now();
    const map = new Map<string, Word>();
    words.forEach((w) => {
      const k = (w.term || '').trim().toLowerCase();
      if (!k) return;
      if ((w.nextReview || 0) <= now && !map.has(k)) {
        map.set(k, w);
      }
    });
    return Array.from(map.values());
  }, [words]);

  const uniqueDueCount = dueTermsList.length;
  const effectiveDue = totalUnique === 0 ? 0 : uniqueDueCount || (dueWordsCount > 0 ? 1 : 0);

  const todayReviewedCount = todayStat.reviewed || 0;
  const reviewTotalDenominator = Math.max(1, effectiveDue + todayReviewedCount);
  const reviewProgressPct =
    effectiveDue === 0
      ? totalUnique > 0
        ? 100
        : 0
      : Math.min(100, Math.round((todayReviewedCount / reviewTotalDenominator) * 100));

  const todayAddedCount = useMemo(() => {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const ms = startOfDay.getTime();
    const set = new Set<string>();
    words.forEach((w) => {
      if ((w.timestamp || 0) >= ms && w.term?.trim()) set.add(w.term.trim().toLowerCase());
    });
    return set.size;
  }, [words]);

  const streakDays = useMemo(() => {
    if (!dailyStats) return 0;
    let streak = 0;
    const d = new Date();
    for (let i = 0; i < 365; i++) {
      const ds = getLocalDateString(d);
      const st = dailyStats[ds];
      if (st && (st.added || 0) + (st.reviewed || 0) + (st.quizzes || 0) > 0) {
        streak++;
        d.setDate(d.getDate() - 1);
      } else if (i === 0) {
        d.setDate(d.getDate() - 1);
      } else {
        break;
      }
    }
    return streak;
  }, [dailyStats]);

  // Unique mastery distribution
  const masteryCounts = useMemo(() => {
    const map = new Map<string, number>();
    words.forEach((w) => {
      const k = (w.term || '').trim().toLowerCase();
      if (!k) return;
      const lvl = Math.min(3, Math.max(0, w.level || 0));
      if (!map.has(k) || lvl < map.get(k)!) map.set(k, lvl);
    });
    const counts = [0, 0, 0, 0];
    map.forEach((lvl) => {
      counts[lvl]++;
    });
    return counts;
  }, [words]);

  // Search matches (EN term + ZH/EN definition)
  const searchMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const seen = new Set<string>();
    const out: Word[] = [];
    for (const w of words) {
      const k = (w.term || '').trim().toLowerCase();
      if (!k || seen.has(k)) continue;
      if (
        k.includes(q) ||
        (w.def || '').toLowerCase().includes(q) ||
        (w.defEn || '').toLowerCase().includes(q)
      ) {
        seen.add(k);
        out.push(w);
        if (out.length >= 6) break;
      }
    }
    return out;
  }, [query, words]);

  const isChineseQuery = /[\u4e00-\u9fa5]/.test(query.trim());

  // Recent unique captures (6–8 items)
  const recentWords = useMemo(() => {
    const seen = new Set<string>();
    const sorted = [...words].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    const out: Word[] = [];
    for (const w of sorted) {
      const k = (w.term || '').trim().toLowerCase();
      if (!k || seen.has(k)) continue;
      if (recentCatFilter !== 'all' && (w.category || '未分類') !== recentCatFilter) continue;
      seen.add(k);
      out.push(w);
      if (out.length >= 6) break;
    }
    return out;
  }, [words, recentCatFilter]);

  const handleSearchSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = query.trim();
    if (!q) return;

    if (searchMatches.length > 0) {
      onSelectWord(searchMatches[0]);
      setQuery('');
      setSearchNotice(null);
      return;
    }

    if (/[\u4e00-\u9fa5]/.test(q)) {
      setSearchNotice(t('home.search_zh_hint'));
      return;
    }

    onOpenAdd(q, activeCaptureCat !== '未分類' ? activeCaptureCat : undefined);
    setQuery('');
    setSearchNotice(null);
  };

  const handleAskAI = (prompt: string) => {
    if (onSendToDockedAI && typeof window !== 'undefined' && window.innerWidth >= 1280) {
      onSendToDockedAI(prompt);
    } else if (onStartAIChat) {
      onStartAIChat(prompt);
    }
  };

  const activeQuote = QUOTE_KEYS[quoteIdx % QUOTE_KEYS.length];
  const starterCategories = useMemo(
    () => ['The Bear / S1', 'Friends', lang === 'en' ? 'Daily Slang' : '日常口語'],
    [lang]
  );
  const starterSamples = ['nail it', 'call it a day'];

  const reviewChips = dueTermsList.slice(0, 3);
  const extraDueCount = Math.max(0, dueTermsList.length - reviewChips.length);

  return (
    <div className="relative w-full space-y-5 pt-1 pb-20 lg:pb-8">
      {/* ── Top Row: Date + Desktop Streak/Utilities/Add button ── */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[13px] font-medium text-ink-secondary min-w-0">
          <span className="truncate">{dateLabel}</span>
          <Calendar className="w-3.5 h-3.5 text-ink-muted shrink-0" />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 px-3 min-h-[32px] rounded-full bg-surface-elevated border border-border-subtle text-xs font-medium text-ink shadow-sm tabular-nums whitespace-nowrap">
            <Flame className="w-3.5 h-3.5 text-accent shrink-0" />
            <span>{t('home.streak_pill', { days: streakDays })}</span>
          </span>

          {onUpdateSettings && (
            <button
              type="button"
              onClick={() => onUpdateSettings({ darkMode: !settings.darkMode })}
              aria-label={settings.darkMode ? t('nav.light_mode') : t('nav.dark_mode')}
              title={settings.darkMode ? t('nav.light_mode') : t('nav.dark_mode')}
              className="hidden lg:inline-flex w-8 h-8 rounded-full items-center justify-center text-ink-secondary hover:bg-surface-hover hover:text-ink transition cursor-pointer"
            >
              {settings.darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          )}

          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label={t('nav.settings')}
              title={t('nav.settings')}
              className="hidden lg:inline-flex w-8 h-8 rounded-full items-center justify-center text-ink-secondary hover:bg-surface-hover hover:text-ink transition cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenAdd()}
            className="hidden lg:inline-flex vm-btn-primary rounded-xl min-h-[36px] px-4 text-[13px] whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{t('nav.add_word')}</span>
          </button>
        </div>
      </div>

      {/* ── Greeting + Hand-drawn Underline + Sprig + Coffee Marginalia ── */}
      <section className="flex items-start justify-between gap-3 pt-1">
        <div className="min-w-0 space-y-2.5">
          <div className="inline-flex items-start gap-1.5 flex-wrap">
            <h1
              className={`relative inline-block font-serif text-[34px] sm:text-[42px] font-medium text-ink leading-[1.12] ${
                lang === 'en' ? 'tracking-[-0.02em]' : 'tracking-[0.01em]'
              }`}
            >
              <span>
                {greeting}
                {lang === 'en' ? ',' : ''}
              </span>
              <BrushUnderline className="absolute left-0 -bottom-2 w-full h-3.5" />
            </h1>
            <BotanicalSprig
              variant="small"
              className="w-10 h-8 sm:w-12 sm:h-9 -mt-0.5 shrink-0 opacity-90"
            />
          </div>

          <p className="text-[13.5px] sm:text-[14.5px] text-ink-secondary leading-[1.55] max-w-md pt-0.5">
            {t('home.subtitle_1')}
            <br />
            {t('home.subtitle_2')}
          </p>
        </div>

        {/* Handwritten weekday note + coffee cup doodle (compact on mobile, expressive on desktop) */}
        <div className="flex items-end gap-1 sm:gap-2 shrink-0 pt-1 sm:pt-3 pr-0.5 sm:pr-2">
          <div className="flex flex-col items-end -rotate-3">
            <span className="font-hand text-[16px] sm:text-[21px] text-ink-secondary leading-[1.05] text-right whitespace-nowrap">
              {weekdayStudyNote}
            </span>
            <svg
              aria-hidden="true"
              viewBox="0 0 36 14"
              fill="none"
              className="w-6 sm:w-8 h-3 mt-0.5 text-ink-muted"
            >
              <path
                d="M2 3C12 10 24 11 33 8"
                stroke="currentColor"
                strokeOpacity="0.65"
                strokeWidth="1.25"
                strokeLinecap="round"
              />
              <path
                d="M28 5L33 8L28 11.5"
                stroke="currentColor"
                strokeOpacity="0.65"
                strokeWidth="1.25"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <CoffeeDoodle className="w-11 h-10 sm:w-14 sm:h-12 shrink-0" />
        </div>
      </section>

      {/* ── Search Bar with Embedded Terracotta Look up Button + Try Chips ── */}
      <section className="space-y-2.5">
        <div className="relative">
          <form
            onSubmit={handleSearchSubmit}
            className="flex items-center gap-2 rounded-2xl bg-surface-elevated border border-border-strong/65 p-1.5 pl-4 shadow-sm focus-within:border-accent transition"
          >
            <Search className="w-4 h-4 text-ink-muted shrink-0 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (searchNotice) setSearchNotice(null);
              }}
              placeholder={t('home.search_placeholder_v2')}
              className="flex-1 min-w-0 bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none py-2"
            />
            <kbd className="hidden sm:inline-flex items-center px-2 py-1 rounded-md bg-surface-subtle/90 border border-border-subtle text-[11px] font-mono text-ink-muted shrink-0">
              ⌘ K
            </kbd>
            <button
              type="submit"
              className="vm-btn-primary rounded-xl min-h-[38px] px-4 text-[13px] shrink-0 whitespace-nowrap"
            >
              <span>{t('home.look_up')}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </form>

          {/* Search dropdown */}
          {query.trim() && (
            <div
              className="absolute left-0 right-0 mt-1.5 rounded-xl bg-surface-elevated border border-border-subtle z-30 overflow-hidden animate-enter"
              style={{ boxShadow: 'var(--vm-shadow-md)' }}
            >
              {searchMatches.length > 0 && (
                <div className="divide-y divide-border-subtle">
                  {searchMatches.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => {
                        onSelectWord(w);
                        setQuery('');
                        setSearchNotice(null);
                      }}
                      className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-surface-subtle transition cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm font-semibold text-ink truncate">{w.term}</span>
                        <Badge tone="neutral">{w.pos}</Badge>
                        <span className="text-xs text-ink-secondary truncate">
                          {getWordDisplayDef(w, lang)}
                        </span>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                    </button>
                  ))}
                </div>
              )}

              <div className="p-2 bg-surface-subtle/60 border-t border-border-subtle flex flex-col gap-1">
                {searchNotice && <p className="px-2 py-1 text-xs text-warn">{searchNotice}</p>}
                {!isChineseQuery ? (
                  <button
                    type="button"
                    onClick={() => {
                      const q = query.trim();
                      onOpenAdd(q, activeCaptureCat !== '未分類' ? activeCaptureCat : undefined);
                      setQuery('');
                    }}
                    className="w-full px-3 min-h-[40px] rounded-lg text-xs font-medium text-accent-text hover:bg-accent-soft transition flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {t('home.search_quick_add', {
                        q: query.trim(),
                        cat:
                          activeCaptureCat === '未分類'
                            ? t('cat.uncategorized_short')
                            : activeCaptureCat
                      })}
                    </span>
                  </button>
                ) : (
                  <>
                    {searchMatches.length === 0 && (
                      <p className="px-2.5 py-1 text-xs text-ink-muted">
                        {t('home.search_no_local', { q: query.trim() })}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        handleAskAI(t('home.search_ask_ai', { q: query.trim() }));
                        setQuery('');
                        setSearchNotice(null);
                      }}
                      className="w-full px-3 min-h-[40px] rounded-lg text-xs font-medium text-accent-text hover:bg-accent-soft transition flex items-center gap-2 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{t('home.search_ask_ai', { q: query.trim() })}</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Try Chips Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onOpenAdd(
                  'serendipity',
                  activeCaptureCat !== '未分類' ? activeCaptureCat : undefined
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-subtle/90 border border-border-subtle text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink transition cursor-pointer"
            >
              <span className="w-2 h-2 rounded-full bg-success-solid shrink-0" />
              <span>{t('home.try_prefix')} serendipity</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenAdd('ephemeral', activeCaptureCat !== '未分類' ? activeCaptureCat : undefined)
              }
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-subtle/90 border border-border-subtle text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink transition cursor-pointer"
            >
              <BookOpen className="w-3 h-3 text-ink-muted shrink-0" />
              <span>ephemeral</span>
            </button>
            <button
              type="button"
              onClick={() =>
                handleAskAI(
                  lang === 'en'
                    ? 'Explain the phrase "Could you say that again?" and suggest 2 more natural TV equivalents.'
                    : '請解釋片語「Could you say that again?」並提供 2 個更道地的美劇說法。'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-subtle/90 border border-border-subtle text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink transition cursor-pointer"
            >
              <Sparkles className="w-3 h-3 text-accent-text shrink-0" />
              <span>{t('home.try_phrase')}</span>
            </button>
          </div>
          <span className="hidden xl:inline text-[11.5px] text-ink-muted">
            {t('home.enter_hint')}
          </span>
        </div>
      </section>

      {/* ── 2-Column Bento: TODAY'S REVIEW Washi-Taped Card + Dashed Quote Card ── */}
      <section className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-2">
        {/* Left: TODAY'S REVIEW */}
        <div className="md:col-span-7 vm-journal-card relative pt-6 pb-5 px-5 flex flex-col justify-between overflow-visible">
          {/* Terracotta Washi Tape */}
          <WashiTape
            variant="terracotta"
            className="absolute -top-2.5 left-1/2 -translate-x-1/2 w-24 h-6 -rotate-3 z-10"
          />

          {/* Botanical sprig inside right side (clear of Preview all link) */}
          <BotanicalSprig
            variant="branch"
            className="pointer-events-none select-none absolute right-2.5 bottom-12 w-16 h-24 opacity-65"
          />

          <div className="relative z-[1] space-y-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.08em] text-ink-muted uppercase">
              <span>{t('home.todays_review_eyebrow')}</span>
              <RefreshCw className="w-3 h-3 text-ink-muted" />
            </div>

            {totalUnique === 0 ? (
              <div className="space-y-1.5 pr-12">
                <div className="flex items-baseline gap-2.5 flex-wrap">
                  <span className="font-serif text-[34px] sm:text-[38px] font-medium leading-none text-ink tabular-nums">
                    0 {t('home.words_unit')}
                  </span>
                  <span className="text-[13.5px] text-ink-secondary">
                    {t('home.empty_ready_suffix')}
                  </span>
                </div>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  {t('home.empty_desc')}
                </p>
              </div>
            ) : effectiveDue > 0 ? (
              <div className="space-y-3 pr-10">
                <div className="flex items-baseline gap-2.5 flex-wrap">
                  <span className="font-serif text-[36px] sm:text-[42px] font-medium leading-none text-ink tabular-nums">
                    {effectiveDue} {t('home.words_unit')}
                  </span>
                  <span className="text-[13.5px] text-ink-secondary">
                    {t('home.due_suffix')}
                  </span>
                </div>

                {/* Two-tone warm progress bar */}
                <div className="flex items-center gap-3">
                  <div className="flex-1 h-2 rounded-full bg-surface-active/80 overflow-hidden flex">
                    <div
                      className="h-full bg-accent transition-all duration-300"
                      style={{ width: `${Math.min(100, reviewProgressPct * 0.72)}%` }}
                    />
                    <div
                      className="h-full bg-success-solid transition-all duration-300"
                      style={{ width: `${Math.min(100, reviewProgressPct * 0.28)}%` }}
                    />
                  </div>
                  <span className="text-[11.5px] text-ink-muted tabular-nums whitespace-nowrap">
                    {t('home.done_of_total', {
                      done: todayReviewedCount,
                      total: reviewTotalDenominator
                    })}
                  </span>
                </div>

                {/* Due word preview chips */}
                {reviewChips.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {reviewChips.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => onSelectWord(w)}
                        className="px-2.5 py-1 rounded-md bg-surface-subtle/90 border border-border-subtle text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink transition cursor-pointer"
                      >
                        {w.term}
                      </button>
                    ))}
                    {extraDueCount > 0 && (
                      <span className="text-[11.5px] text-ink-muted pl-1 tabular-nums">
                        {t('home.more_words', { count: extraDueCount })}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2 pr-12">
                <div className="font-serif text-[26px] sm:text-[30px] font-medium leading-tight text-ink">
                  {t('home.all_done_title')}
                </div>
                <p className="text-xs sm:text-[13px] text-ink-secondary leading-relaxed">
                  {t('home.all_done_desc')}
                </p>
              </div>
            )}
          </div>

          {/* Bottom CTA row */}
          <div className="relative z-[1] flex items-center justify-between gap-3 pt-5 mt-auto">
            {totalUnique === 0 ? (
              <button
                type="button"
                onClick={() => onOpenAdd()}
                className="vm-btn-primary rounded-xl min-h-[40px] px-5 text-[13.5px]"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>{t('home.empty_cta')}</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (onStudyCategory) onStudyCategory('all');
                    else setTab('review');
                  }}
                  className="vm-btn-primary rounded-xl min-h-[40px] px-5 text-[13.5px]"
                >
                  {effectiveDue > 0 ? (
                    <>
                      <span>{t('home.start_review')}</span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {todayAddedCount > 0
                          ? t('home.today_added_cta', { count: todayAddedCount })
                          : t('home.free_practice')}
                      </span>
                    </>
                  )}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setTab('list')}
              className="text-[12.5px] font-medium text-ink-secondary underline underline-offset-4 decoration-border-strong hover:text-ink transition cursor-pointer whitespace-nowrap"
            >
              {t('home.preview_all')}
            </button>
          </div>
        </div>

        {/* Right: Dashed Quote Card */}
        <div className="md:col-span-5 vm-quote-card relative p-5 flex flex-col justify-between min-h-[196px]">
          <button
            type="button"
            onClick={() => setQuoteIdx((i) => (i + 1) % QUOTE_KEYS.length)}
            aria-label="Next quote"
            title="Next quote"
            className="absolute top-3.5 right-3.5 p-1 rounded-full hover:bg-surface-hover/60 transition cursor-pointer"
          >
            <HandDrawnHeart className="w-6 h-6" />
          </button>

          <div className="space-y-2.5 pr-7 pt-1">
            <blockquote className="font-serif text-[20px] sm:text-[22px] font-medium text-ink leading-[1.32]">
              “{t(activeQuote.text)}”
            </blockquote>
            <div className="relative inline-block">
              <cite className="not-italic text-[13px] font-medium text-ink-secondary">
                — {t(activeQuote.author)}
              </cite>
              <span
                aria-hidden="true"
                className="block h-[2px] w-full mt-0.5 rounded-full bg-accent/45"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 pt-4">
            <span className="font-hand text-[19px] text-ink-secondary leading-none">
              {t('home.quote_caption')}
            </span>
            <CurvedArrow className="w-7 h-4 shrink-0" />
          </div>
        </div>
      </section>

      {/* ── Collapsible Progress & Mastery Strip ── */}
      {totalUnique > 0 && showProgress && (
        <section className="vm-journal-card p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-5 animate-enter">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-ink-secondary">
                {t('home.daily_goal_label')}
              </span>
              <div className="flex items-center gap-2">
                <span className="tabular-nums text-ink font-medium">
                  {t('home.daily_goal_progress', { done: dailyDone, target: dailyGoalTarget })}
                </span>
                {onUpdateHomeConfig && homeConfig && (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateHomeConfig({
                          ...homeConfig,
                          dailyGoalTarget: Math.max(5, dailyGoalTarget - 5)
                        })
                      }
                      className="vm-btn-secondary w-6 h-6 text-xs"
                    >
                      −
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateHomeConfig({
                          ...homeConfig,
                          dailyGoalTarget: Math.min(500, dailyGoalTarget + 5)
                        })
                      }
                      className="vm-btn-secondary w-6 h-6 text-xs"
                    >
                      +
                    </button>
                  </div>
                )}
              </div>
            </div>
            <div className="h-2.5 rounded-full bg-surface-active overflow-hidden">
              <div
                className="h-full bg-accent transition-all"
                style={{
                  width: `${Math.min(100, Math.round((dailyDone / Math.max(1, dailyGoalTarget)) * 100))}%`
                }}
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-ink-secondary">
              {t('home.mastery_label')}
            </div>
            <div className="h-2.5 rounded-full bg-surface-active overflow-hidden flex">
              <div
                className="bg-ink-muted/40 h-full"
                style={{ width: `${(masteryCounts[0] / totalUnique) * 100}%` }}
              />
              <div
                className="bg-warn h-full"
                style={{ width: `${(masteryCounts[1] / totalUnique) * 100}%` }}
              />
              <div
                className="bg-accent h-full"
                style={{ width: `${(masteryCounts[2] / totalUnique) * 100}%` }}
              />
              <div
                className="bg-success-solid h-full"
                style={{ width: `${(masteryCounts[3] / totalUnique) * 100}%` }}
              />
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-muted tabular-nums">
              <span>
                {t('level.0')}: {masteryCounts[0]}
              </span>
              <span>
                {t('level.1')}: {masteryCounts[1]}
              </span>
              <span>
                {t('level.2')}: {masteryCounts[2]}
              </span>
              <span>
                {t('level.3')}: {masteryCounts[3]}
              </span>
            </div>
          </div>
        </section>
      )}

      {/* ── Recent words Editorial Table / Starter Notebook when 0 words ── */}
      <section className="space-y-2.5 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="font-serif text-[22px] font-medium text-ink leading-none">
              {totalUnique === 0 ? t('home.starter_title') : t('home.recent_title')}
            </h2>
            {recentCatFilter !== 'all' && (
              <>
                <Badge tone="accent">{recentCatFilter}</Badge>
                {onStudyCategory && (
                  <button
                    type="button"
                    onClick={() => onStudyCategory(recentCatFilter)}
                    className="text-xs font-medium text-accent-text hover:underline cursor-pointer"
                  >
                    {t('home.study_cat')}
                  </button>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-3">
            {totalUnique > 0 && (
              <button
                type="button"
                onClick={toggleProgress}
                className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink transition cursor-pointer"
              >
                <span>{t('home.progress_toggle')}</span>
                {showProgress ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setTab('list')}
              className="text-[12.5px] font-medium text-ink-secondary hover:text-ink transition cursor-pointer whitespace-nowrap"
            >
              {t('home.view_all')}
            </button>
          </div>
        </div>

        {totalUnique === 0 ? (
          <div className="vm-journal-card p-5 space-y-4">
            <p className="text-xs text-ink-muted">{t('home.starter_cat_label')}</p>
            <div className="flex flex-wrap gap-2">
              {starterCategories.map((catName) => {
                const exists =
                  createdStarterCat === catName ||
                  metas.some((m) => m.name.toLowerCase() === catName.toLowerCase());
                return (
                  <button
                    key={catName}
                    type="button"
                    onClick={() => {
                      if (
                        onAddCategory &&
                        !metas.some((m) => m.name.toLowerCase() === catName.toLowerCase())
                      ) {
                        onAddCategory(catName);
                      }
                      saveLastCategory(catName, uid);
                      setCreatedStarterCat(catName);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 min-h-[38px] rounded-xl border text-xs font-medium transition cursor-pointer ${
                      exists
                        ? 'bg-success-soft text-success border-[var(--vm-success-border)]'
                        : 'bg-surface border-border-strong text-ink hover:bg-surface-hover'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>{catName}</span>
                    {exists && (
                      <span className="text-[11px] opacity-85">
                        · {t('home.starter_cat_created')}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-border-subtle flex flex-wrap items-center gap-2">
              <span className="text-xs text-ink-muted">{t('home.starter_sample_label')}</span>
              {starterSamples.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() =>
                    onOpenAdd(
                      sample,
                      createdStarterCat ||
                        (activeCaptureCat !== '未分類' ? activeCaptureCat : undefined)
                    )
                  }
                  className="vm-chip px-3 min-h-[32px] text-xs font-medium cursor-pointer"
                >
                  {sample} →
                </button>
              ))}
            </div>
          </div>
        ) : recentWords.length === 0 ? (
          <EmptyState
            icon={<Search className="w-4 h-4" />}
            title={t('list.empty_filter_title')}
            action={
              <button
                type="button"
                onClick={() => setRecentCatFilter('all')}
                className="vm-btn-secondary min-h-[36px] px-3 text-xs"
              >
                {t('list.empty_filter_reset')}
              </button>
            }
          />
        ) : (
          <div className="vm-journal-card divide-y divide-border-subtle/80 overflow-hidden">
            {recentWords.map((w, idx) => {
              const cat = w.category && w.category !== '未分類' ? w.category : undefined;
              const catColor = cat ? getCategoryColor(cat) : null;
              const numClass = `vm-num-${idx % 4}`;
              return (
                <div
                  key={w.id}
                  onClick={() => onSelectWord(w)}
                  className="px-3.5 sm:px-4 py-3 grid grid-cols-[auto_minmax(0,1fr)_auto] md:grid-cols-[auto_minmax(135px,1fr)_minmax(115px,1fr)_minmax(170px,1.5fr)_auto] items-center gap-3 hover:bg-surface-subtle/60 transition cursor-pointer"
                >
                  {/* 1. Pastel Numbered Circle */}
                  <span
                    className={`${numClass} w-8 h-8 rounded-full flex items-center justify-center font-serif text-[14px] font-semibold tabular-nums shrink-0`}
                  >
                    {idx + 1}
                  </span>

                  {/* 2. Word + IPA phonetic (plus mobile def stacked underneath) */}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-serif text-[16px] font-medium text-ink truncate leading-tight">
                        {w.term}
                      </span>
                    </div>
                    <div className="text-[11.5px] font-mono text-ink-muted truncate mt-0.5">
                      {w.phonetic || w.pos}
                    </div>
                    <div className="md:hidden text-xs text-ink-secondary truncate mt-0.5">
                      {getWordDisplayDef(w, lang)}
                    </div>
                  </div>

                  {/* 3. Primary Definition (desktop grid col) */}
                  <div className="hidden md:block text-[13px] text-ink-secondary truncate">
                    {getWordDisplayDef(w, lang)}
                  </div>

                  {/* 4. Italic Serif Example Sentence (or category chip fallback) */}
                  <div className="hidden md:block min-w-0">
                    {w.ex ? (
                      <p className="font-serif italic text-[13.5px] text-ink-secondary truncate">
                        {w.ex}
                      </p>
                    ) : cat && catColor ? (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] text-[11px] font-medium ${catColor.bgClass} ${catColor.textClass}`}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: catColor.dot }}
                        />
                        <span className="truncate max-w-[130px]">{cat}</span>
                      </span>
                    ) : null}
                  </div>

                  {/* 5. Audio / Star / More actions */}
                  <div
                    className="flex items-center gap-0.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => speakWithSettings(w.term, settings)}
                      aria-label={t('list.speak')}
                      title={t('list.speak')}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-accent-text hover:bg-surface-hover transition cursor-pointer"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                    {onToggleStarTerm && (
                      <button
                        type="button"
                        onClick={() => onToggleStarTerm(w.term)}
                        aria-label={t('nav.starred')}
                        title={t('nav.starred')}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center hover:bg-surface-hover transition cursor-pointer ${
                          w.isStarred ? 'text-accent' : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        <Star
                          className="w-4 h-4"
                          fill={w.isStarred ? 'currentColor' : 'none'}
                        />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectWord(w)}
                      aria-label={t('home.more_actions')}
                      title={t('home.more_actions')}
                      className="hidden sm:flex w-8 h-8 rounded-lg items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-hover transition cursor-pointer"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
