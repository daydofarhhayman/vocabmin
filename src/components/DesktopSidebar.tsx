import React, { useMemo, useState } from 'react';
import {
  Home,
  Bookmark,
  History,
  BookOpen,
  BarChart2,
  Sparkles,
  Plus,
  Star,
  Clock,
  Sun,
  Moon,
  Settings,
  LogOut,
  LogIn,
  FolderCog,
  Inbox,
  Layers
} from 'lucide-react';
import { User } from 'firebase/auth';
import { Word, Article, DailyStats, AppSettings, ViewTab } from '../types';
import { getLocalDateString } from '../services/storage';
import { useI18n } from '../i18n';
import { buildCategoryMetas, getCategoryColor } from '../utils/categoryHelpers';
import { SproutIcon } from './ui';

interface DesktopSidebarProps {
  currentTab: ViewTab;
  setTab: (tab: ViewTab) => void;
  words: Word[];
  articles: Article[];
  dailyStats: DailyStats;
  dailyGoalTarget: number;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onOpenSettings: () => void;
  onOpenAdd: (initialTerm?: string, category?: string) => void;
  onNavigateToListCategory: (category: string) => void;
  onStudyCategory: (category: string) => void;
  selectedListCategory?: string;
  onOpenCategoryManager?: () => void;
  onToggleHomeProgress?: () => void;
  homeProgressOpen?: boolean;
  user: User | null;
  onLogin: () => void;
  onLogout: () => void;
}

const STARRED_KEY = '__STARRED__';
const UNCAT_KEY = '未分類';

export const DesktopSidebar: React.FC<DesktopSidebarProps> = ({
  currentTab,
  setTab,
  words,
  articles,
  dailyStats,
  dailyGoalTarget,
  settings,
  onUpdateSettings,
  onOpenSettings,
  onOpenAdd,
  onNavigateToListCategory,
  onStudyCategory,
  selectedListCategory = 'all',
  onOpenCategoryManager,
  user,
  onLogin,
  onLogout
}) => {
  const { t } = useI18n();
  const [hideEmptyCats, setHideEmptyCats] = useState(true);
  const [showAllCatsCompact, setShowAllCatsCompact] = useState(false);

  const brandName = (settings.appNickname || 'VocabMin').trim() || 'VocabMin';
  const isDefaultBrand = brandName === 'VocabMin';

  const { metas, uncategorizedCount, starredCount, totalUnique } = useMemo(
    () => buildCategoryMetas(settings.customCategories ?? [], words),
    [settings.customCategories, words]
  );

  const uniqueDueCount = useMemo(() => {
    const now = Date.now();
    const s = new Set<string>();
    words.forEach((w) => {
      if ((w.nextReview || 0) <= now && w.term?.trim()) {
        s.add(w.term.trim().toLowerCase());
      }
    });
    return s.size;
  }, [words]);

  const { visibleGroupsByRoot, hiddenEmptyCount } = useMemo(() => {
    const roots = new Map<string, typeof metas>();
    let hidden = 0;
    metas.forEach((m) => {
      if (hideEmptyCats && m.count === 0 && m.name !== selectedListCategory) {
        hidden++;
        return;
      }
      const arr = roots.get(m.root) || [];
      arr.push(m);
      roots.set(m.root, arr);
    });
    return { visibleGroupsByRoot: Array.from(roots.entries()), hiddenEmptyCount: hidden };
  }, [metas, hideEmptyCats, selectedListCategory]);

  const todayStr = getLocalDateString();
  const todayStat = dailyStats?.[todayStr] || { added: 0, reviewed: 0, quizzes: 0 };
  const dailyDone = (todayStat.reviewed || 0) + (todayStat.added || 0);
  const goalTarget = Math.max(1, dailyGoalTarget || 15);
  const remaining = Math.max(0, goalTarget - dailyDone);
  const goalPct = Math.min(100, Math.round((dailyDone / goalTarget) * 100));

  const userDisplayName = user
    ? user.isAnonymous
      ? t('nav.guest_badge')
      : user.displayName || user.email?.split('@')[0] || 'User'
    : t('nav.guest_badge');

  const userInitial = userDisplayName.slice(0, 1).toUpperCase();
  const isListTab = currentTab === 'list';

  const navItems: {
    id: string;
    label: string;
    icon: React.ReactNode;
    active: boolean;
    rightBadge?: React.ReactNode;
    onClick: () => void;
  }[] = [
    {
      id: 'home',
      label: t('nav.home'),
      icon: <Home className="w-[17px] h-[17px]" />,
      active: currentTab === 'home',
      rightBadge:
        currentTab === 'home' ? (
          <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
        ) : undefined,
      onClick: () => setTab('home')
    },
    {
      id: 'list',
      label: t('nav.list'),
      icon: <Bookmark className="w-[17px] h-[17px]" />,
      active: isListTab,
      rightBadge: (
        <span className="text-xs font-medium text-ink-muted tabular-nums">{totalUnique}</span>
      ),
      onClick: () => onNavigateToListCategory('all')
    },
    {
      id: 'review',
      label: t('nav.study_short'),
      icon: <History className="w-[17px] h-[17px]" />,
      active: currentTab === 'review' || currentTab === 'quiz',
      rightBadge:
        uniqueDueCount > 0 ? (
          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-accent text-accent-contrast text-[11px] font-semibold tabular-nums flex items-center justify-center leading-none">
            {uniqueDueCount > 99 ? '99+' : uniqueDueCount}
          </span>
        ) : undefined,
      onClick: () => onStudyCategory('all')
    },
    {
      id: 'reader',
      label: t('nav.reader_short'),
      icon: <BookOpen className="w-[17px] h-[17px]" />,
      active: currentTab === 'reader',
      rightBadge:
        articles.length > 0 ? (
          <span className="text-xs font-medium text-ink-muted tabular-nums">
            {articles.length}
          </span>
        ) : undefined,
      onClick: () => setTab('reader')
    },
    {
      id: 'progress',
      label: t('nav.progress'),
      icon: <BarChart2 className="w-[17px] h-[17px]" />,
      active: currentTab === 'progress',
      onClick: () => setTab('progress')
    },
    {
      id: 'ai',
      label: t('nav.ai'),
      icon: <Sparkles className="w-[17px] h-[17px]" />,
      active: currentTab === 'ai',
      onClick: () => setTab('ai')
    }
  ];

  const compactCats = showAllCatsCompact ? metas : metas.slice(0, 6);

  return (
    <aside
      aria-label={t('nav.aria')}
      className="hidden lg:flex flex-col w-[248px] xl:w-[256px] shrink-0 h-screen sticky top-0 bg-sidebar border-r border-border-subtle px-3 py-4 select-none overflow-hidden"
    >
      {/* Top: Brand lockup (pinned) */}
      <button
        type="button"
        onClick={() => setTab('home')}
        className="w-full shrink-0 flex flex-col items-start gap-0.5 px-1.5 py-1 mb-3 rounded-xl hover:bg-surface-hover/50 transition cursor-pointer text-left"
      >
        <div className="flex items-center gap-2.5">
          <img
            src="/vocabmin-icon.svg"
            alt={t('nav.brand_alt')}
            width={36}
            height={36}
            decoding="async"
            className="vm-brand-icon w-9 h-9 rounded-xl shrink-0 shadow-sm"
          />
          <span className="font-serif text-[26px] font-semibold tracking-[-0.02em] leading-none truncate">
            {isDefaultBrand ? (
              <>
                <span className="text-ink">Vocab</span>
                <span className="text-accent">Min</span>
              </>
            ) : (
              <span className="text-ink">{brandName}</span>
            )}
          </span>
        </div>
        <span className="font-hand text-[16px] text-ink-secondary pl-[44px] -mt-0.5 leading-tight tracking-wide whitespace-nowrap">
          {t('nav.tagline')}
        </span>
      </button>

      {/* Scrollable Middle: Primary Nav + Single Authoritative Category Tree (A3) */}
      <div className="flex-1 min-h-0 overflow-y-auto vm-scrollbar space-y-5 pr-0.5">
        <nav className="space-y-0.5">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13.5px] transition cursor-pointer ${
                item.active
                  ? 'bg-surface-hover text-ink font-semibold shadow-sm'
                  : 'text-ink-secondary font-medium hover:bg-surface-hover/55 hover:text-ink'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className={item.active ? 'text-accent-text' : 'text-ink-muted'}>
                  {item.icon}
                </span>
                <span className="truncate">{item.label}</span>
              </span>
              {item.rightBadge}
            </button>
          ))}
        </nav>

        {/* Single Category Tree */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between px-3">
            <span className="text-[10.5px] font-semibold tracking-[0.08em] text-ink-muted uppercase">
              {t('nav.my_categories')}
            </span>
            <div className="flex items-center gap-1">
              {onOpenCategoryManager && (
                <button
                  type="button"
                  onClick={onOpenCategoryManager}
                  aria-label={t('cat.manage')}
                  title={t('cat.manage')}
                  className="vm-hit-44-y w-6 h-6 rounded-md text-ink-muted hover:text-ink hover:bg-surface-hover flex items-center justify-center transition cursor-pointer"
                >
                  <FolderCog className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenAdd()}
                aria-label={t('nav.add_word')}
                title={t('nav.add_word')}
                className="vm-hit-44-y w-6 h-6 rounded-md text-ink-muted hover:text-ink hover:bg-surface-hover flex items-center justify-center transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Full tree on Word List page */}
          {isListTab ? (
            <div className="space-y-2">
              <div className="space-y-0.5">
                <CatNavRow
                  active={selectedListCategory === 'all'}
                  icon={<Layers className="w-3.5 h-3.5" />}
                  label={t('cat.all')}
                  count={totalUnique}
                  onClick={() => onNavigateToListCategory('all')}
                />
                <CatNavRow
                  active={selectedListCategory === STARRED_KEY}
                  icon={<Star className="w-3.5 h-3.5" />}
                  label={t('cat.starred')}
                  count={starredCount}
                  onClick={() => onNavigateToListCategory(STARRED_KEY)}
                />
                <CatNavRow
                  active={selectedListCategory === UNCAT_KEY}
                  icon={<Inbox className="w-3.5 h-3.5" />}
                  label={t('cat.uncategorized_short')}
                  count={uncategorizedCount}
                  onClick={() => onNavigateToListCategory(UNCAT_KEY)}
                />
              </div>

              {metas.length > 0 ? (
                <div className="pt-1.5 border-t border-border-subtle space-y-0.5">
                  {visibleGroupsByRoot.map(([root, items]) => {
                    const color = getCategoryColor(root);
                    const isNested = items.length > 1 || items[0].name.includes('/');
                    if (!isNested) {
                      const m = items[0];
                      return (
                        <CatNavRow
                          key={m.name}
                          active={selectedListCategory === m.name}
                          dotColor={color.dot}
                          label={m.name}
                          count={m.count}
                          onClick={() => onNavigateToListCategory(m.name)}
                        />
                      );
                    }
                    return (
                      <div key={root} className="space-y-0.5 pt-1">
                        <div className="flex items-center gap-2 px-3 py-1 text-[11.5px] font-medium text-ink-muted">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: color.dot }}
                          />
                          <span className="truncate">{root}</span>
                        </div>
                        <div className="pl-2.5 ml-3 border-l border-border-subtle space-y-0.5">
                          {items.map((m) => (
                            <CatNavRow
                              key={m.name}
                              active={selectedListCategory === m.name}
                              label={m.label}
                              count={m.count}
                              onClick={() => onNavigateToListCategory(m.name)}
                            />
                          ))}
                        </div>
                      </div>
                    );
                  })}

                  {(hiddenEmptyCount > 0 || !hideEmptyCats) &&
                    metas.some((m) => m.count === 0) && (
                      <button
                        type="button"
                        onClick={() => setHideEmptyCats((v) => !v)}
                        className="w-full text-left px-3 py-1.5 text-[11.5px] text-ink-muted hover:text-ink transition cursor-pointer"
                      >
                        {hideEmptyCats
                          ? `${t('list.show_empty_cats')} (${hiddenEmptyCount})`
                          : t('list.hide_empty_cats')}
                      </button>
                    )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenAdd()}
                  className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs text-ink-muted hover:text-accent-text hover:bg-surface-hover/50 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('nav.create_first_cat')}</span>
                </button>
              )}
            </div>
          ) : (
            /* Compact view on non-list pages so sidebar stays uncluttered */
            <>
              {compactCats.length > 0 ? (
                <div className="space-y-0.5">
                  {compactCats.map((cat) => {
                    const color = getCategoryColor(cat.name);
                    return (
                      <CatNavRow
                        key={cat.name}
                        active={false}
                        dotColor={color.dot}
                        label={cat.name}
                        count={cat.count}
                        onClick={() => onNavigateToListCategory(cat.name)}
                      />
                    );
                  })}
                  {metas.length > 6 && (
                    <button
                      type="button"
                      onClick={() => setShowAllCatsCompact((v) => !v)}
                      className="w-full text-left px-3 py-1 text-[11.5px] text-ink-muted hover:text-ink transition cursor-pointer"
                    >
                      {showAllCatsCompact
                        ? t('common.collapse')
                        : `${t('common.expand')} (+${metas.length - 6})`}
                    </button>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenAdd()}
                  className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs text-ink-muted hover:text-accent-text hover:bg-surface-hover/50 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('nav.create_first_cat')}</span>
                </button>
              )}

              <div className="pt-2 mt-2 border-t border-border-subtle space-y-0.5">
                <button
                  type="button"
                  onClick={() => onStudyCategory('all')}
                  className="w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-[13px] text-ink-secondary hover:bg-surface-hover/55 hover:text-ink transition cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Clock className="w-3.5 h-3.5 text-accent-text/80 shrink-0" />
                    <span className="truncate">{t('nav.review_later')}</span>
                  </span>
                  <span className="text-xs text-ink-muted tabular-nums shrink-0">
                    {uniqueDueCount}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateToListCategory(STARRED_KEY)}
                  className="w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-[13px] text-ink-secondary hover:bg-surface-hover/55 hover:text-ink transition cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Star className="w-3.5 h-3.5 text-warn shrink-0" />
                    <span className="truncate">{t('nav.starred')}</span>
                  </span>
                  <span className="text-xs text-ink-muted tabular-nums shrink-0">
                    {starredCount}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Bottom section: Daily goal card + User profile footer (always visible, never pushed off) */}
      <div className="shrink-0 space-y-3 pt-4 border-t border-border-subtle/60 mt-3">
        <div className="rounded-xl bg-surface/90 border border-border-strong/60 p-3 space-y-2.5 shadow-sm">
          <div className="flex items-center gap-2.5">
            <SproutIcon className="w-7 h-7 shrink-0" />
            <div className="min-w-0">
              <div className="font-serif text-[14.5px] font-medium text-ink leading-tight">
                {t('home.daily_goal_label')}
              </div>
              <div className="text-[11.5px] text-ink-secondary tabular-nums mt-0.5">
                {t('home.daily_goal_words', { done: dailyDone, target: goalTarget })}
              </div>
            </div>
          </div>

          <div className="h-2 rounded-full bg-surface-active/80 overflow-hidden">
            <div
              className="h-full rounded-full bg-accent transition-all duration-300"
              style={{ width: `${goalPct}%` }}
            />
          </div>

          <button
            type="button"
            onClick={() => onStudyCategory('all')}
            className="text-[11px] font-medium text-ink-secondary hover:text-accent-text transition cursor-pointer text-left"
          >
            {remaining > 0
              ? t('home.daily_goal_more', { count: remaining })
              : t('home.daily_goal_done')}
          </button>
        </div>

        {/* User Footer + Compact Utility Icons */}
        <div className="flex items-center justify-between gap-1.5 px-0.5 pt-0.5">
          <div className="flex items-center gap-2 min-w-0">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={userDisplayName}
                className="w-8 h-8 rounded-full object-cover border border-border-strong shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-accent-soft text-accent-text border border-border-strong/60 flex items-center justify-center font-serif font-semibold text-[13px] shrink-0">
                {userInitial}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-[12.5px] font-semibold text-ink truncate leading-tight">
                {userDisplayName}
              </div>
              <div className="text-[11px] text-ink-muted whitespace-nowrap leading-tight mt-0.5">
                {t('nav.keep_going')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onUpdateSettings({ darkMode: !settings.darkMode })}
              aria-label={settings.darkMode ? t('nav.light_mode') : t('nav.dark_mode')}
              title={settings.darkMode ? t('nav.light_mode') : t('nav.dark_mode')}
              className="vm-hit-44-y w-7 h-7 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover flex items-center justify-center transition cursor-pointer"
            >
              {settings.darkMode ? (
                <Sun className="w-3.5 h-3.5" />
              ) : (
                <Moon className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label={t('nav.settings')}
              title={t('nav.settings')}
              className="vm-hit-44-y w-7 h-7 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover flex items-center justify-center transition cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
            {user ? (
              <button
                type="button"
                onClick={onLogout}
                aria-label={t('nav.logout')}
                title={t('nav.logout')}
                className="vm-hit-44-y w-7 h-7 rounded-lg text-ink-muted hover:text-danger hover:bg-danger-soft flex items-center justify-center transition cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onLogin}
                aria-label={t('nav.login')}
                title={t('nav.login')}
                className="vm-hit-44-y w-7 h-7 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover flex items-center justify-center transition cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
};

const CatNavRow: React.FC<{
  active: boolean;
  label: string;
  count: number;
  icon?: React.ReactNode;
  dotColor?: string;
  onClick: () => void;
}> = ({ active, label, count, icon, dotColor, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-[13px] transition cursor-pointer ${
      active
        ? 'bg-surface-hover text-ink font-semibold'
        : 'text-ink-secondary hover:bg-surface-hover/55 hover:text-ink'
    }`}
  >
    <span className="flex items-center gap-2.5 min-w-0">
      {icon && <span className={active ? 'text-accent-text' : 'text-ink-muted'}>{icon}</span>}
      {dotColor && (
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0"
          style={{ backgroundColor: dotColor }}
        />
      )}
      <span className="truncate">{label}</span>
    </span>
    <span className="text-xs text-ink-muted tabular-nums shrink-0">{count}</span>
  </button>
);
