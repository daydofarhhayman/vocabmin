import React, { useState, useMemo } from 'react';
import {
  Search,
  Plus,
  Play,
  BookOpen,
  Sparkles,
  Volume2,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  Flame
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
import { Badge, EmptyState } from './ui';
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
  onAddWords?: (newWords: Partial<Word>[]) => void;
  homeConfig?: HomeConfig;
  onUpdateHomeConfig?: (newConfig: HomeConfig) => void;
  onStudyCategory?: (category: string) => void;
  onActiveStudyQuestionChange?: (q: ActiveStudyQuestion | null) => void;
  onRecordQuizActivity?: () => void;
}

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
  homeConfig,
  onUpdateHomeConfig,
  onStudyCategory
}) => {
  const { t, lang, formatDate } = useI18n();
  const [query, setQuery] = useState('');
  const [showProgress, setShowProgress] = useState(false);
  const [recentCatFilter, setRecentCatFilter] = useState<string>('all');
  const [searchNotice, setSearchNotice] = useState<string | null>(null);

  const uid = user?.uid;
  const activeCaptureCat = loadLastCategory(uid);

  const todayStr = getLocalDateString();
  const todayStat = dailyStats?.[todayStr] || { added: 0, reviewed: 0, quizzes: 0 };
  const dailyGoalTarget = homeConfig?.dailyGoalTarget ?? 15;
  const dailyDone = (todayStat.reviewed || 0) + (todayStat.added || 0);

  // Greeting by local hour
  const greeting = useMemo(() => {
    const h = new Date().getHours();
    if (h < 12) return t('home.greeting_morning');
    if (h < 18) return t('home.greeting_afternoon');
    return t('home.greeting_evening');
  }, [t]);

  const dateLabel = useMemo(
    () => formatDate(new Date(), { month: 'short', day: 'numeric', weekday: 'short' }),
    [formatDate]
  );

  // Consistent unique-term stats (fixes U7 count mismatch!)
  const { metas, totalUnique } = useMemo(
    () => buildCategoryMetas(settings.customCategories ?? [], words),
    [settings.customCategories, words]
  );

  const uniqueDueCount = useMemo(() => {
    const now = Date.now();
    const set = new Set<string>();
    words.forEach((w) => {
      if ((w.nextReview || 0) <= now && w.term?.trim()) {
        set.add(w.term.trim().toLowerCase());
      }
    });
    return set.size;
  }, [words]);

  const effectiveDue = totalUnique === 0 ? 0 : (uniqueDueCount || (dueWordsCount > 0 ? 1 : 0));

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
      if (st && ((st.added || 0) + (st.reviewed || 0) + (st.quizzes || 0)) > 0) {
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
    map.forEach((lvl) => { counts[lvl]++; });
    return counts;
  }, [words]);

  // Search matches (both EN term and ZH/EN definition!)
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
      if (out.length >= 8) break;
    }
    return out;
  }, [words, recentCatFilter]);

  const activeCategories = metas.slice(0, 4);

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

    // Fix I4: Never ignore Chinese Enter silently!
    if (/[\u4e00-\u9fa5]/.test(q)) {
      setSearchNotice(t('home.search_zh_hint'));
      return;
    }

    onOpenAdd(q, activeCaptureCat !== '未分類' ? activeCaptureCat : undefined);
    setQuery('');
    setSearchNotice(null);
  };

  const levelTone = (lvl: number): 'neutral' | 'warn' | 'accent' | 'success' => {
    if (lvl >= 3) return 'success';
    if (lvl === 2) return 'accent';
    if (lvl === 1) return 'warn';
    return 'neutral';
  };

  return (
    <div className="w-full max-w-4xl mx-auto space-y-6 py-2 sm:py-4 pb-20 lg:pb-6">
      {/* ── Section 1: Compact Workspace Header + Quick Search/Capture ── */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              {greeting}
            </h1>
            <p className="text-xs text-ink-muted mt-0.5">{dateLabel}</p>
          </div>

          <div className="flex items-center gap-4 text-xs text-ink-secondary tabular-nums">
            <span>
              <strong className="text-ink font-semibold">{totalUnique}</strong> {t('home.stat_total')}
            </span>
            <span>
              <strong className={effectiveDue > 0 ? 'text-accent-text font-semibold' : 'text-ink font-semibold'}>
                {effectiveDue}
              </strong>{' '}
              {t('home.stat_due')}
            </span>
            <span className="inline-flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-warn" />
              <strong className="text-ink font-semibold">{t('home.stat_days', { days: streakDays })}</strong>
            </span>
          </div>
        </div>

        {/* Search / Quick Capture Bar */}
        <div className="relative">
          <form onSubmit={handleSearchSubmit} className="relative">
            <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (searchNotice) setSearchNotice(null);
              }}
              placeholder={t('home.search_placeholder')}
              className="vm-input w-full pl-10 pr-24 min-h-[48px] text-sm"
            />
            {query.trim() && (
              <button
                type="submit"
                className="vm-btn-primary absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] px-3 text-xs"
              >
                {isChineseQuery ? t('common.search') : t('nav.add_short')}
              </button>
            )}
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
                        <span className="text-xs text-ink-secondary truncate">{getWordDisplayDef(w, lang)}</span>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                    </button>
                  ))}
                </div>
              )}

              <div className="p-2 bg-surface-subtle/60 border-t border-border-subtle flex flex-col gap-1">
                {searchNotice && (
                  <p className="px-2 py-1 text-xs text-warn">{searchNotice}</p>
                )}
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
                        cat: activeCaptureCat === '未分類' ? t('cat.uncategorized_short') : activeCaptureCat
                      })}
                    </span>
                  </button>
                ) : (
                  <>
                    {searchMatches.length === 0 && (
                      <p className="px-2.5 py-1 text-xs text-ink-muted">{t('home.search_no_local', { q: query.trim() })}</p>
                    )}
                    {onStartAIChat && (
                      <button
                        type="button"
                        onClick={() => {
                          onStartAIChat(t('home.search_ask_ai', { q: query.trim() }));
                          setQuery('');
                          setSearchNotice(null);
                        }}
                        className="w-full px-3 min-h-[40px] rounded-lg text-xs font-medium text-accent-text hover:bg-accent-soft transition flex items-center gap-2 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{t('home.search_ask_ai', { q: query.trim() })}</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Active MRU Category Quick-Lock Pills */}
        {activeCategories.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <span className="text-xs text-ink-muted shrink-0 mr-1">{t('home.active_cats')}</span>
            {activeCategories.map((m) => {
              const color = getCategoryColor(m.name);
              const isLocked = activeCaptureCat === m.name;
              return (
                <button
                  key={m.name}
                  type="button"
                  onClick={() => {
                    saveLastCategory(m.name, uid);
                    setRecentCatFilter((prev) => (prev === m.name ? 'all' : m.name));
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 min-h-[32px] rounded-[6px] text-xs font-medium whitespace-nowrap shrink-0 border transition cursor-pointer ${
                    recentCatFilter === m.name
                      ? 'bg-accent-soft text-accent-text border-accent/40'
                      : isLocked
                      ? `${color.bgClass} ${color.textClass} border-border-strong`
                      : 'bg-surface-subtle text-ink-secondary border-border-subtle hover:bg-surface-hover'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: color.dot }} />
                  <span>{m.name}</span>
                  <span className="opacity-70 tabular-nums">{m.count}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* ── Section 2: Dynamic Today's Focus Callout (Zero contradiction!) ── */}
      <section className="rounded-xl bg-surface-subtle border border-border-subtle p-5 sm:p-6">
        {totalUnique === 0 ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-ink">{t('home.empty_title')}</h2>
              <p className="text-sm text-ink-secondary leading-relaxed max-w-lg">
                {t('home.empty_desc')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenAdd()}
              className="vm-btn-primary min-h-[48px] sm:min-h-[40px] px-5 text-sm shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{t('home.empty_cta')}</span>
            </button>
          </div>
        ) : effectiveDue > 0 ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-ink">
                {t('home.due_title', { count: effectiveDue })}
              </h2>
              <p className="text-sm text-ink-secondary">{t('home.due_desc')}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {todayAddedCount > 0 && onStudyCategory && (
                <button
                  type="button"
                  onClick={() => onStudyCategory('__TODAY__')}
                  className="vm-btn-secondary min-h-[44px] sm:min-h-[38px] px-3.5 text-xs"
                >
                  {t('home.today_added_cta', { count: todayAddedCount })}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (onStudyCategory) onStudyCategory('all');
                  else setTab('review');
                }}
                className="vm-btn-primary min-h-[48px] sm:min-h-[40px] px-5 text-sm"
              >
                <Play className="w-4 h-4" />
                <span>{t('home.start_review')}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-ink">{t('home.all_done_title')}</h2>
              <p className="text-sm text-ink-secondary">{t('home.all_done_desc')}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setTab('reader')}
                className="vm-btn-secondary min-h-[44px] sm:min-h-[38px] px-3.5 text-xs"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>{t('home.go_reader')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (todayAddedCount > 0 && onStudyCategory) onStudyCategory('__TODAY__');
                  else setTab('review');
                }}
                className="vm-btn-primary min-h-[44px] sm:min-h-[38px] px-4 text-xs"
              >
                {todayAddedCount > 0
                  ? t('home.today_added_cta', { count: todayAddedCount })
                  : t('home.free_practice')}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* ── Section 3: Recent Captures (Compact Notion List) + Collapsible Progress ── */}
      {totalUnique > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-ink">{t('home.recent_title')}</h2>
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
            <button
              type="button"
              onClick={() => setTab('list')}
              className="text-xs font-medium text-ink-muted hover:text-ink transition cursor-pointer"
            >
              {t('home.view_all')}
            </button>
          </div>

          {recentWords.length === 0 ? (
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
            <div className="rounded-xl border border-border-subtle bg-surface divide-y divide-border-subtle">
              {recentWords.map((w) => {
                const cat = w.category && w.category !== '未分類' ? w.category : undefined;
                const catColor = cat ? getCategoryColor(cat) : null;
                return (
                  <div
                    key={w.id}
                    onClick={() => onSelectWord(w)}
                    className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-surface-subtle transition cursor-pointer"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-3 min-w-0 flex-1">
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-sm font-semibold text-ink">{w.term}</span>
                        {w.phonetic && (
                          <span className="hidden md:inline text-xs font-mono text-ink-muted">
                            {w.phonetic}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Badge tone="neutral">{w.pos}</Badge>
                        <span className="text-xs sm:text-sm text-ink-secondary truncate">
                          {getWordDisplayDef(w, lang)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {cat && catColor && (
                        <span className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] text-[11px] font-medium ${catColor.bgClass} ${catColor.textClass}`}>
                          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: catColor.dot }} />
                          <span className="max-w-[110px] truncate">{cat}</span>
                        </span>
                      )}
                      <Badge tone={levelTone(w.level || 0)} className="hidden md:inline-flex">
                        {t(`level.${Math.min(3, Math.max(0, w.level || 0))}` as any)}
                      </Badge>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          speakWithSettings(w.term, settings);
                        }}
                        aria-label={t('list.speak')}
                        className="vm-btn-ghost min-w-[40px] min-h-[40px] sm:min-w-[30px] sm:min-h-[30px]"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Collapsible Compact Progress & Daily Goal Strip */}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setShowProgress((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink transition cursor-pointer py-1"
            >
              <span>{t('home.progress_toggle')}</span>
              {showProgress ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {showProgress && (
              <div className="mt-2 p-4 rounded-xl bg-surface-subtle border border-border-subtle grid grid-cols-1 sm:grid-cols-2 gap-5 animate-enter">
                {/* Daily goal (single source: homeConfig.dailyGoalTarget) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-ink-secondary">{t('home.daily_goal_label')}</span>
                    <div className="flex items-center gap-2">
                      <span className="tabular-nums text-ink font-medium">
                        {t('home.daily_goal_progress', { done: dailyDone, target: dailyGoalTarget })}
                      </span>
                      {onUpdateHomeConfig && homeConfig && (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateHomeConfig({ ...homeConfig, dailyGoalTarget: Math.max(5, dailyGoalTarget - 5) })
                            }
                            className="vm-btn-secondary w-6 h-6 text-xs"
                          >
                            −
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateHomeConfig({ ...homeConfig, dailyGoalTarget: Math.min(500, dailyGoalTarget + 5) })
                            }
                            className="vm-btn-secondary w-6 h-6 text-xs"
                          >
                            +
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="h-2 rounded-full bg-surface-active overflow-hidden">
                    <div
                      className="h-full bg-accent transition-all"
                      style={{ width: `${Math.min(100, Math.round((dailyDone / Math.max(1, dailyGoalTarget)) * 100))}%` }}
                    />
                  </div>
                </div>

                {/* Mastery distribution */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-ink-secondary">{t('home.mastery_label')}</div>
                  <div className="h-2 rounded-full bg-surface-active overflow-hidden flex">
                    {totalUnique > 0 && (
                      <>
                        <div className="bg-ink-muted/40 h-full" style={{ width: `${(masteryCounts[0] / totalUnique) * 100}%` }} />
                        <div className="bg-warn h-full" style={{ width: `${(masteryCounts[1] / totalUnique) * 100}%` }} />
                        <div className="bg-accent h-full" style={{ width: `${(masteryCounts[2] / totalUnique) * 100}%` }} />
                        <div className="bg-success h-full" style={{ width: `${(masteryCounts[3] / totalUnique) * 100}%` }} />
                      </>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-muted tabular-nums">
                    <span>{t('level.0')}: {masteryCounts[0]}</span>
                    <span>{t('level.1')}: {masteryCounts[1]}</span>
                    <span>{t('level.2')}: {masteryCounts[2]}</span>
                    <span>{t('level.3')}: {masteryCounts[3]}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
