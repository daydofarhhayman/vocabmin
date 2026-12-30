import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Flame,
  Play,
  Plus,
  Target,
  TrendingUp,
  Award,
  BookmarkCheck
} from 'lucide-react';
import { Article, DailyStats, Word } from '../types';
import { getLocalDateString } from '../services/storage';
import { useI18n } from '../i18n';
import { computeProgressOverview, getActivityTrend } from '../utils/progressStats';
import { getCategoryColor } from '../utils/categoryHelpers';
import { getDailyPageDecor } from '../utils/dailyTheme';
import { SproutIcon, WashiTape, BrushUnderline, BotanicalSprig } from './ui';

interface ProgressViewProps {
  words: Word[];
  articles: Article[];
  dailyStats: DailyStats;
  customCategories?: string[];
  dailyGoalTarget: number;
  onUpdateDailyGoal: (target: number) => void;
  onOpenAdd: () => void;
  onOpenReader: () => void;
  onStudyCategory: (category: string) => void;
}

export const ProgressView: React.FC<ProgressViewProps> = ({
  words,
  articles,
  dailyStats,
  customCategories = [],
  dailyGoalTarget,
  onUpdateDailyGoal,
  onOpenAdd,
  onOpenReader,
  onStudyCategory
}) => {
  const { t } = useI18n();
  const dailyDecor = useMemo(() => getDailyPageDecor(getLocalDateString(), 'progress'), []);
  const [rangeDays, setRangeDays] = useState<14 | 30>(14);
  const [selectedDayIdx, setSelectedDayIdx] = useState<number | null>(null);

  const overview = useMemo(
    () => computeProgressOverview(words, articles, dailyStats, customCategories),
    [words, articles, dailyStats, customCategories]
  );

  const trend = useMemo(() => getActivityTrend(dailyStats, rangeDays), [dailyStats, rangeDays]);

  const maxBarValue = useMemo(
    () => Math.max(1, ...trend.map((pt) => pt.total)),
    [trend]
  );

  const activeDaysInRange = useMemo(
    () => trend.filter((pt) => pt.total > 0).length,
    [trend]
  );

  const totalActionsInRange = useMemo(
    () => trend.reduce((acc, pt) => acc + pt.total, 0),
    [trend]
  );

  const safeGoalTarget = Math.max(5, Math.min(500, dailyGoalTarget || 15));
  const dailyDone = overview.todayReviewed + overview.todayAdded;
  const goalPct = Math.min(100, Math.round((dailyDone / safeGoalTarget) * 100));
  const goalRemaining = Math.max(0, safeGoalTarget - dailyDone);

  const selectedPoint =
    selectedDayIdx !== null && selectedDayIdx >= 0 && selectedDayIdx < trend.length
      ? trend[selectedDayIdx]
      : null;

  // Empty 0-word state (fixes A1 + warm paper empty notebook feel)
  if (overview.totalUnique === 0) {
    return (
      <div className="w-full max-w-4xl mx-auto space-y-6 py-2 sm:py-4 animate-enter">
        <header className="space-y-1">
          <div className="inline-flex items-start gap-1.5 flex-wrap">
            <h1 className="relative inline-block font-serif text-3xl sm:text-[36px] font-medium text-ink leading-tight tracking-[-0.015em]">
              <span>{t('progress.title')}</span>
              <BrushUnderline className="absolute left-0 -bottom-1.5 w-full h-3" />
            </h1>
            <BotanicalSprig
              variant="small"
              className="w-9 h-7 sm:w-10 sm:h-8 -mt-0.5 shrink-0 opacity-90"
            />
          </div>
          <p className="text-sm text-ink-secondary mt-1.5">{t('progress.subtitle')}</p>
        </header>

        <section className="vm-quote-card relative px-6 sm:px-10 py-12 text-center space-y-5 overflow-visible">
          <WashiTape
            variant={dailyDecor.washiVariant}
            className={`absolute -top-2.5 left-1/2 -translate-x-1/2 w-20 sm:w-24 h-5 sm:h-6 ${dailyDecor.washiRotateClass} z-10`}
          />
          <BotanicalSprig
            variant="branch"
            className="pointer-events-none select-none absolute right-2.5 bottom-2.5 w-12 h-16 sm:w-14 sm:h-20 opacity-45"
          />

          <div className="w-14 h-14 rounded-2xl bg-surface-subtle border border-border-subtle flex items-center justify-center mx-auto">
            <SproutIcon className="w-9 h-9" />
          </div>

          <div className="space-y-2 max-w-md mx-auto">
            <h2 className="font-serif text-2xl font-medium text-ink">
              {t('progress.empty_title')}
            </h2>
            <p className="text-sm text-ink-secondary leading-relaxed">
              {t('progress.empty_desc')}
            </p>
            <p className="font-hand text-xl text-ink-muted pt-1">
              {t('progress.empty_note')}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={onOpenAdd}
              className="vm-btn-primary w-full sm:w-auto min-h-[46px] sm:min-h-[40px] px-5 text-sm"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>{t('progress.empty_cta_add')}</span>
            </button>
            <button
              type="button"
              onClick={onOpenReader}
              className="vm-btn-secondary w-full sm:w-auto min-h-[46px] sm:min-h-[40px] px-5 text-sm"
            >
              <BookOpen className="w-4 h-4 shrink-0" />
              <span>{t('progress.empty_cta_read')}</span>
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="w-full max-w-5xl mx-auto space-y-5 py-2 sm:py-4 pb-8 animate-enter">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-start gap-1.5 flex-wrap">
            <h1 className="relative inline-block font-serif text-3xl sm:text-[36px] font-medium text-ink leading-tight tracking-[-0.015em]">
              <span>{t('progress.title')}</span>
              <BrushUnderline className="absolute left-0 -bottom-1.5 w-full h-3" />
            </h1>
            <BotanicalSprig
              variant="small"
              className="w-9 h-7 sm:w-10 sm:h-8 -mt-0.5 shrink-0 opacity-90"
            />
          </div>
          <p className="text-sm text-ink-secondary mt-1.5">{t('progress.subtitle')}</p>
        </div>

        {overview.dueToday > 0 && (
          <button
            type="button"
            onClick={() => onStudyCategory('all')}
            className="vm-btn-primary min-h-[44px] sm:min-h-[38px] px-4 text-sm shrink-0"
          >
            <Play className="w-3.5 h-3.5 shrink-0" />
            <span>{t('progress.start_review', { count: overview.dueToday })}</span>
          </button>
        )}
      </header>

      {/* 4 Summary Cards (1 subtle WashiTape accent on the first card) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 pt-1">
        <div className="vm-journal-card relative p-4 sm:p-5 space-y-1.5">
          <WashiTape
            variant={dailyDecor.washiVariant}
            className={`absolute -top-2.5 left-5 w-16 h-5 ${dailyDecor.washiRotateClass} z-10`}
          />
          <div className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
            <BookmarkCheck className="w-3.5 h-3.5 text-accent-text shrink-0" />
            <span className="truncate">{t('progress.card_total')}</span>
          </div>
          <div className="font-serif text-3xl font-medium text-ink tabular-nums leading-tight">
            {overview.totalUnique}
          </div>
          <div className="text-xs text-ink-secondary tabular-nums truncate">
            {t('progress.card_total_sub', { count: overview.todayAdded })}
          </div>
        </div>

        <div className="vm-journal-card p-4 sm:p-5 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
            <Award className="w-3.5 h-3.5 text-success shrink-0" />
            <span className="truncate">{t('progress.card_mastery')}</span>
          </div>
          <div className="font-serif text-3xl font-medium text-ink tabular-nums leading-tight">
            {overview.masteryRate}%
          </div>
          <div className="text-xs text-ink-secondary tabular-nums truncate">
            {t('progress.card_mastery_sub', {
              count: overview.masteredCount,
              total: overview.totalUnique
            })}
          </div>
        </div>

        <div className="vm-journal-card p-4 sm:p-5 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
            <Flame className="w-3.5 h-3.5 text-accent shrink-0" />
            <span className="truncate">{t('progress.card_streak')}</span>
          </div>
          <div className="font-serif text-3xl font-medium text-ink tabular-nums leading-tight">
            {t('progress.card_streak_days', { days: overview.currentStreak })}
          </div>
          <div className="text-xs text-ink-secondary tabular-nums truncate">
            {t('progress.card_streak_best', {
              days: overview.longestStreak,
              active: overview.totalActiveDays
            })}
          </div>
        </div>

        <div className="vm-journal-card p-4 sm:p-5 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
            <BookOpen className="w-3.5 h-3.5 text-info shrink-0" />
            <span className="truncate">{t('progress.card_reading')}</span>
          </div>
          <div className="font-serif text-3xl font-medium text-ink tabular-nums leading-tight">
            {t('progress.card_reading_val', {
              read: overview.readArticlesCount,
              total: overview.totalArticlesCount
            })}
          </div>
          <div className="text-xs text-ink-secondary tabular-nums truncate">
            {t('progress.card_reading_sub', {
              mins: overview.estimatedReadMinutes,
              saved: overview.savedWordsFromArticles
            })}
          </div>
        </div>
      </section>

      {/* 14 / 30-day Pure SVG Activity Trend */}
      <section className="vm-journal-card p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-accent-text shrink-0" />
              <h2 className="font-serif text-xl font-medium text-ink">
                {t('progress.trend_title')}
              </h2>
            </div>
            <p className="text-xs text-ink-muted">
              {t('progress.trend_subtitle', { days: rangeDays })}
            </p>
          </div>

          <div className="inline-flex p-0.5 rounded-lg bg-surface-subtle border border-border-subtle shrink-0">
            {([14, 30] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setRangeDays(d);
                  setSelectedDayIdx(null);
                }}
                className={`px-3 min-h-[36px] sm:min-h-[30px] rounded-md text-xs font-medium transition cursor-pointer ${
                  rangeDays === d
                    ? 'bg-surface-elevated text-ink shadow-xs font-semibold'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {d === 14 ? t('progress.trend_14') : t('progress.trend_30')}
              </button>
            ))}
          </div>
        </div>

        {/* Inline SVG Stacked Bar Chart */}
        <div className="w-full overflow-x-auto no-scrollbar">
          <svg
            viewBox={`0 0 ${rangeDays * 24} 136`}
            className="w-full min-w-[300px] h-[156px]"
            role="img"
            aria-label={t('progress.trend_subtitle', { days: rangeDays })}
          >
            {/* Baseline & mid guide */}
            <line
              x1="0"
              y1="108"
              x2={rangeDays * 24}
              y2="108"
              stroke="var(--vm-border-strong)"
              strokeWidth="1"
            />
            <line
              x1="0"
              y1="60"
              x2={rangeDays * 24}
              y2="60"
              stroke="var(--vm-border)"
              strokeDasharray="3 4"
              strokeWidth="1"
            />

            {trend.map((pt, idx) => {
              const slotW = 24;
              const barW = rangeDays === 14 ? 14 : 11;
              const x = idx * slotW + (slotW - barW) / 2;
              const chartH = 92;
              const revH = (pt.reviewed / maxBarValue) * chartH;
              const addH = (pt.added / maxBarValue) * chartH;
              const quizH = (pt.quizzes / maxBarValue) * chartH;
              const isSelected = selectedDayIdx === idx;
              const labelStep = rangeDays === 14 ? 2 : 5;
              const showLabel = idx % labelStep === 0 || idx === trend.length - 1;

              return (
                <g
                  key={pt.dateStr}
                  className="cursor-pointer"
                  onClick={() => setSelectedDayIdx(idx)}
                  onMouseEnter={() => setSelectedDayIdx(idx)}
                >
                  {/* Full-height hit area */}
                  <rect
                    x={idx * slotW}
                    y="6"
                    width={slotW}
                    height="104"
                    fill={isSelected ? 'var(--vm-accent-soft)' : 'transparent'}
                    rx="4"
                  />

                  {pt.total === 0 ? (
                    <circle
                      cx={x + barW / 2}
                      cy="104"
                      r="1.8"
                      fill="var(--vm-border-strong)"
                    />
                  ) : (
                    <>
                      {/* Reviewed (bottom, accent) */}
                      {revH > 0 && (
                        <rect
                          x={x}
                          y={108 - revH}
                          width={barW}
                          height={Math.max(2, revH)}
                          rx="2"
                          fill="var(--vm-accent)"
                        />
                      )}
                      {/* Added (middle, sage green) */}
                      {addH > 0 && (
                        <rect
                          x={x}
                          y={108 - revH - addH}
                          width={barW}
                          height={Math.max(2, addH)}
                          rx="2"
                          fill="var(--vm-success-solid)"
                        />
                      )}
                      {/* Quizzes (top, warm amber) */}
                      {quizH > 0 && (
                        <rect
                          x={x}
                          y={108 - revH - addH - quizH}
                          width={barW}
                          height={Math.max(2, quizH)}
                          rx="2"
                          fill="var(--vm-warn)"
                        />
                      )}
                    </>
                  )}

                  {showLabel && (
                    <text
                      x={x + barW / 2}
                      y="126"
                      textAnchor="middle"
                      fontSize="9.5"
                      fill="var(--vm-text-muted)"
                    >
                      {pt.shortLabel}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        {/* Legend + Active day readout */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-subtle text-xs">
          <div className="flex flex-wrap items-center gap-3 text-ink-secondary">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-accent" />
              {t('progress.trend_legend_review')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-success-solid" />
              {t('progress.trend_legend_add')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-warn" />
              {t('progress.trend_legend_quiz')}
            </span>
          </div>

          <div className="text-ink-muted tabular-nums">
            {selectedPoint
              ? t('progress.trend_day_detail', {
                  date: selectedPoint.dateStr,
                  reviewed: selectedPoint.reviewed,
                  added: selectedPoint.added,
                  quizzes: selectedPoint.quizzes
                })
              : t('progress.trend_active_summary', {
                  active: activeDaysInRange,
                  days: rangeDays,
                  total: totalActionsInRange
                })}
          </div>
        </div>
      </section>

      {/* Mastery Distribution + Daily Goal Adjuster */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 vm-journal-card p-5 space-y-4">
          <div className="space-y-0.5">
            <h2 className="font-serif text-xl font-medium text-ink">
              {t('progress.mastery_title')}
            </h2>
            <p className="text-xs text-ink-muted tabular-nums">
              {t('progress.mastery_upcoming', {
                due: overview.dueToday,
                upcoming: overview.dueNext7Days
              })}
            </p>
          </div>

          <div className="h-3.5 rounded-full bg-surface-active overflow-hidden flex">
            {[
              { count: overview.masteryCounts[0], cls: 'bg-ink-muted/40' },
              { count: overview.masteryCounts[1], cls: 'bg-warn' },
              { count: overview.masteryCounts[2], cls: 'bg-accent' },
              { count: overview.masteryCounts[3], cls: 'bg-success-solid' }
            ].map((seg, i) => (
              <div
                key={i}
                className={`${seg.cls} h-full transition-all duration-300`}
                style={{
                  width: `${overview.totalUnique > 0 ? (seg.count / overview.totalUnique) * 100 : 0}%`
                }}
              />
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {[
              { lvl: 0, dotCls: 'bg-ink-muted/50' },
              { lvl: 1, dotCls: 'bg-warn' },
              { lvl: 2, dotCls: 'bg-accent' },
              { lvl: 3, dotCls: 'bg-success-solid' }
            ].map(({ lvl, dotCls }) => {
              const count = overview.masteryCounts[lvl];
              const pct =
                overview.totalUnique > 0
                  ? Math.round((count / overview.totalUnique) * 100)
                  : 0;
              return (
                <div
                  key={lvl}
                  className="p-3 rounded-xl bg-surface-subtle border border-border-subtle space-y-1"
                >
                  <div className="flex items-center gap-1.5 text-xs text-ink-secondary">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${dotCls}`} />
                    <span className="truncate">{t(`level.${lvl}` as any)}</span>
                  </div>
                  <div className="font-serif text-xl font-medium text-ink tabular-nums">
                    {count}
                    <span className="font-sans text-xs text-ink-muted ml-1.5">{pct}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 vm-journal-card p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <SproutIcon className="w-8 h-8 shrink-0" />
              <div>
                <h2 className="font-serif text-xl font-medium text-ink leading-tight">
                  {t('progress.goal_title')}
                </h2>
                <p className="text-xs text-ink-secondary tabular-nums mt-0.5">
                  {t('progress.goal_progress', { done: dailyDone, target: safeGoalTarget })}
                </p>
              </div>
            </div>
            <Target className="w-4 h-4 text-ink-muted shrink-0 mt-1" />
          </div>

          <div className="space-y-2">
            <div className="h-3 rounded-full bg-surface-active overflow-hidden">
              <div
                className="h-full rounded-full bg-accent transition-all duration-300"
                style={{ width: `${goalPct}%` }}
              />
            </div>
            <p className="text-xs font-medium text-ink-secondary tabular-nums">
              {goalRemaining > 0
                ? t('progress.goal_remaining', { count: goalRemaining })
                : t('progress.goal_done')}
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-border-subtle">
            <button
              type="button"
              onClick={() => onUpdateDailyGoal(Math.max(5, safeGoalTarget - 5))}
              aria-label={t('progress.goal_decrease')}
              className="vm-btn-secondary min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[34px] text-sm"
            >
              −5
            </button>
            <span className="font-serif text-xl font-medium text-ink tabular-nums">
              {safeGoalTarget}
            </span>
            <button
              type="button"
              onClick={() => onUpdateDailyGoal(Math.min(500, safeGoalTarget + 5))}
              aria-label={t('progress.goal_increase')}
              className="vm-btn-secondary min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[34px] text-sm"
            >
              +5
            </button>
          </div>
        </div>
      </section>

      {/* Category Mastery Ranking */}
      <section className="vm-journal-card p-5 space-y-4">
        <div className="space-y-0.5">
          <h2 className="font-serif text-xl font-medium text-ink">
            {t('progress.cat_title')}
          </h2>
          <p className="text-xs text-ink-muted">{t('progress.cat_subtitle')}</p>
        </div>

        {overview.categoryRankings.length === 0 ? (
          <p className="text-xs text-ink-muted">{t('progress.cat_empty')}</p>
        ) : (
          <div className="divide-y divide-border-subtle/80">
            {overview.categoryRankings.map((cat) => {
              const displayName = cat.isUncategorized
                ? t('cat.uncategorized_short')
                : cat.name;
              const color = getCategoryColor(cat.name);
              return (
                <div
                  key={cat.name}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: color.dot }}
                        />
                        <span className="text-sm font-medium text-ink truncate">
                          {displayName}
                        </span>
                      </span>
                      <span className="text-xs font-semibold text-ink tabular-nums shrink-0">
                        {cat.masteryPct}%
                      </span>
                    </div>

                    <div className="h-2 rounded-full bg-surface-active overflow-hidden">
                      <div
                        className="h-full rounded-full bg-success-solid transition-all duration-300"
                        style={{ width: `${cat.masteryPct}%` }}
                      />
                    </div>

                    <div className="text-[11px] text-ink-muted tabular-nums">
                      {t('progress.cat_meta', { total: cat.total, due: cat.dueCount })}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onStudyCategory(cat.isUncategorized ? '未分類' : cat.name)}
                    className="vm-btn-secondary min-h-[40px] sm:min-h-[32px] px-3 text-xs shrink-0 self-start sm:self-center"
                  >
                    <span>{t('progress.cat_study')}</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
