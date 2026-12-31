import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  Plus,
  Volume2,
  Star,
  LayoutGrid,
  List as ListIcon,
  CheckSquare,
  Square,
  Trash2,
  Play,
  FolderCog,
  ChevronDown,
  Inbox,
  Layers,
  SlidersHorizontal,
  X
} from 'lucide-react';
import { Word, WordGroup, AppSettings } from '../types';
import { useDialogA11y } from '../utils/useDialogA11y';
import { speakWithSettings } from '../services/tts';
import { getWordDisplayDef, getWordSecondaryDef } from '../utils/wordLang';
import { storage, getLocalDateString } from '../services/storage';
import { useI18n } from '../i18n';
import {
  buildCategoryMetas,
  getCategoryColor,
  executeSafeCategoryMerge
} from '../utils/categoryHelpers';
import { getDailyPageDecor } from '../utils/dailyTheme';
import { computeFloatingMenuPosition } from '../utils/floatingPosition';
import { CategoryCombobox } from './CategoryCombobox';
import { CategoryManagerModal } from './CategoryManagerModal';
import { WordDetailModal } from './WordDetailModal';
import {
  Badge,
  EmptyState,
  WashiTape,
  BrushUnderline,
  SegmentedControl,
  BotanicalSprig,
  DailyMarginalia,
  CurvedArrow
} from './ui';

interface WordListViewProps {
  words: Word[];
  settings: AppSettings;
  onOpenAdd: (term?: string, category?: string) => void;
  onEditWord: (word: Word) => void;
  onDeleteGroup: (term: string) => void;
  onDeleteSingleWord?: (wordId: string, term: string, defSnippet?: string) => void;
  onAddWords?: (newWords: Partial<Word>[]) => void;
  onUpdateWordGroup?: (oldTerm: string, newWords: Partial<Word>[]) => void;
  onUpdateSettings: (settings: Partial<AppSettings>) => void;
  onOpenCambridge: (term: string) => void;
  onUpdateTermCategory?: (term: string, category: string) => void;
  onBatchUpdateTermsCategory?: (terms: string[], newCategory?: string) => unknown;
  onBatchDeleteGroups?: (terms: string[], onConfirmed?: () => void) => void;
  onToggleStarTerm?: (term: string) => void;
  onAddCategory?: (name: string) => void;
  onRenameCategory?: (oldName: string, newName: string) => void;
  onDeleteCategory?: (name: string, opts?: { silent?: boolean }) => void;
  onStudyCategory?: (category: string) => void;
  onBatchBarChange?: (active: boolean) => void;
  onShowToast?: (msg: string) => void;
  initialCategory?: string;
  onClearInitialCategory?: () => void;
  selectedCategory?: string;
  onSelectedCategoryChange?: (cat: string) => void;
  onOpenCategoryManager?: () => void;
}

type SortKey = 'time' | 'alpha' | 'levelAsc' | 'levelDesc';

const STARRED_KEY = '__STARRED__';
const UNCAT_KEY = '未分類';

export const WordListView: React.FC<WordListViewProps> = ({
  words,
  settings,
  onOpenAdd,
  onEditWord,
  onDeleteGroup,
  onDeleteSingleWord,
  onAddWords,
  onUpdateWordGroup,
  onUpdateSettings,
  onOpenCambridge,
  onUpdateTermCategory,
  onBatchUpdateTermsCategory,
  onBatchDeleteGroups,
  onToggleStarTerm,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onStudyCategory,
  onBatchBarChange,
  onShowToast,
  initialCategory,
  onClearInitialCategory,
  selectedCategory: controlledSelectedCategory,
  onSelectedCategoryChange,
  onOpenCategoryManager
}) => {
  const { t, lang } = useI18n();
  const dailyDecor = useMemo(() => getDailyPageDecor(getLocalDateString(), 'wordlist'), []);
  const uid = storage.getCurrentUser()?.uid;
  const sortKeyStorage = uid ? `vocabmin_list_sort_${uid}` : 'vocabmin_list_sort_guest';

  const [localSelectedCat, setLocalSelectedCat] = useState<string>(initialCategory || 'all');
  const selectedCat =
    controlledSelectedCategory !== undefined ? controlledSelectedCategory : localSelectedCat;
  const setSelectedCat = (cat: string) => {
    setLocalSelectedCat(cat);
    onSelectedCategoryChange?.(cat);
  };

  useEffect(() => {
    if (initialCategory) {
      setLocalSelectedCat(initialCategory);
      onSelectedCategoryChange?.(initialCategory);
      onClearInitialCategory?.();
    }
  }, [initialCategory, onClearInitialCategory, onSelectedCategoryChange]);
  const [search, setSearch] = useState('');
  const [posFilter, setPosFilter] = useState<string>('all');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortKey>(() => {
    try {
      const saved = localStorage.getItem(sortKeyStorage);
      if (saved === 'alpha' || saved === 'levelAsc' || saved === 'levelDesc' || saved === 'time') return saved;
    } catch {}
    return 'time';
  });

  const [hideEmptyCats, setHideEmptyCats] = useState(true);
  const [mobileCatSheetOpen, setMobileCatSheetOpen] = useState(false);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const mobileFilterBtnRef = useRef<HTMLButtonElement>(null);
  const mobileFilterPopoverRef = useRef<HTMLDivElement>(null);
  const [mobileFilterPos, setMobileFilterPos] = useState<{
    top: number;
    left: number;
    width: number;
    flipUp: boolean;
    maxHeight: number;
  } | null>(null);

  const updateMobileFilterPos = useCallback(() => {
    const el = mobileFilterBtnRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const next = computeFloatingMenuPosition({
      anchor: rect,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      menuWidth: 256,
      align: 'left',
      gap: 6,
      padding: 12,
      topSafeInset: 16,
      bottomSafeInset: 72,
      minSpaceBeforeFlip: 210,
      preferredMaxHeight: 320,
      minMaxHeight: 160
    });
    setMobileFilterPos(next);
  }, []);

  useEffect(() => {
    if (!mobileFilterOpen) {
      setMobileFilterPos(null);
      return;
    }
    updateMobileFilterPos();
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        mobileFilterBtnRef.current?.contains(target) ||
        mobileFilterPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setMobileFilterOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMobileFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    window.addEventListener('scroll', updateMobileFilterPos, true);
    window.addEventListener('resize', updateMobileFilterPos);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
      window.removeEventListener('scroll', updateMobileFilterPos, true);
      window.removeEventListener('resize', updateMobileFilterPos);
    };
  }, [mobileFilterOpen, updateMobileFilterPos]);
  const mobileSheetRef = useRef<HTMLDivElement>(null);
  const mobileFilterRef = useRef<HTMLDivElement>(null);
  useDialogA11y(mobileCatSheetOpen, () => setMobileCatSheetOpen(false), mobileSheetRef);

  const activeFilterCount = (posFilter !== 'all' ? 1 : 0) + (levelFilter !== 'all' ? 1 : 0);

  useEffect(() => {
    if (!mobileFilterOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (mobileFilterRef.current && !mobileFilterRef.current.contains(e.target as Node)) {
        setMobileFilterOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setMobileFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc, true);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc, true);
    };
  }, [mobileFilterOpen]);
  const [isCatManagerOpen, setIsCatManagerOpen] = useState(false);
  const [detailGroupTerm, setDetailGroupTerm] = useState<string | null>(null);

  // Batch multi-select state
  const [isBatchMode, setIsBatchMode] = useState(false);
  const [selectedTerms, setSelectedTerms] = useState<Set<string>>(new Set());
  const lastClickedIdxRef = useRef<number | null>(null);
  const [undoMove, setUndoMove] = useState<{ prevCategories: { term: string; cat: string }[]; target: string } | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  useEffect(() => {
    onBatchBarChange?.(isBatchMode && selectedTerms.size > 0);
  }, [isBatchMode, selectedTerms.size, onBatchBarChange]);

  useEffect(() => {
    return () => {
      onBatchBarChange?.(false);
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    };
  }, [onBatchBarChange]);

  const handleSortChange = (next: SortKey) => {
    setSortBy(next);
    try {
      localStorage.setItem(sortKeyStorage, next);
    } catch {}
  };

  const categories = settings.customCategories ?? [];

  const { metas, uncategorizedCount, uncategorizedDue, starredCount, totalUnique } = useMemo(
    () => buildCategoryMetas(categories, words),
    [categories, words]
  );

  // Build unique WordGroups
  const groups = useMemo<WordGroup[]>(() => {
    const map = new Map<string, Word[]>();
    words.forEach((w) => {
      const k = (w.term || '').trim().toLowerCase();
      if (!k) return;
      const arr = map.get(k) || [];
      arr.push(w);
      map.set(k, arr);
    });
    const list: WordGroup[] = [];
    map.forEach((entries) => {
      const sortedEntries = [...entries].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      const minLevel = Math.min(...entries.map((e) => e.level || 0));
      const minNextReview = Math.min(...entries.map((e) => e.nextReview || Date.now()));
      const maxLastReview = Math.max(...entries.map((e) => e.lastReview || 0));
      const avgInterval = Math.round(entries.reduce((acc, c) => acc + (c.interval || 1), 0) / entries.length);
      const validCat = entries.find((e) => e.category && e.category !== '未分類')?.category;
      list.push({
        term: sortedEntries[0].term,
        entries: sortedEntries,
        minLevel,
        interval: avgInterval,
        nextReview: minNextReview,
        lastReview: maxLastReview,
        category: validCat,
        phonetic: entries.find((e) => e.phonetic)?.phonetic,
        isStarred: entries.some((e) => e.isStarred)
      });
    });
    return list;
  }, [words]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const out = groups.filter((g) => {
      if (selectedCat === STARRED_KEY && !g.isStarred) return false;
      if (selectedCat === UNCAT_KEY && g.category) return false;
      if (selectedCat !== 'all' && selectedCat !== STARRED_KEY && selectedCat !== UNCAT_KEY) {
        if ((g.category || '') !== selectedCat) return false;
      }
      if (posFilter !== 'all' && !g.entries.some((e) => e.pos === posFilter)) return false;
      if (levelFilter !== 'all' && g.minLevel !== Number(levelFilter)) return false;
      if (q) {
        const hitTerm = g.term.toLowerCase().includes(q);
        const hitEntry = g.entries.some(
          (e) =>
            (e.def || '').toLowerCase().includes(q) ||
            (e.defEn || '').toLowerCase().includes(q) ||
            (e.ex || '').toLowerCase().includes(q)
        );
        if (!hitTerm && !hitEntry) return false;
      }
      return true;
    });

    out.sort((a, b) => {
      if (sortBy === 'alpha') return a.term.localeCompare(b.term);
      if (sortBy === 'levelAsc') return a.minLevel - b.minLevel;
      if (sortBy === 'levelDesc') return b.minLevel - a.minLevel;
      const aTs = Math.max(...a.entries.map((e) => e.timestamp || 0));
      const bTs = Math.max(...b.entries.map((e) => e.timestamp || 0));
      return bTs - aTs;
    });

    return out;
  }, [groups, selectedCat, posFilter, levelFilter, search, sortBy]);

  // Group categories by '/' root for virtual hierarchy display
  const { visibleGroupsByRoot, hiddenEmptyCount } = useMemo(() => {
    const roots = new Map<string, typeof metas>();
    let hidden = 0;
    metas.forEach((m) => {
      if (hideEmptyCats && m.count === 0 && m.name !== selectedCat) {
        hidden++;
        return;
      }
      const arr = roots.get(m.root) || [];
      arr.push(m);
      roots.set(m.root, arr);
    });
    return { visibleGroupsByRoot: Array.from(roots.entries()), hiddenEmptyCount: hidden };
  }, [metas, hideEmptyCats, selectedCat]);

  const activeCategoryLabel =
    selectedCat === 'all'
      ? t('cat.all')
      : selectedCat === STARRED_KEY
      ? t('cat.starred')
      : selectedCat === UNCAT_KEY
      ? t('cat.uncategorized')
      : selectedCat;

  const activeCategoryDue = useMemo(() => {
    if (selectedCat === 'all') {
      return groups.filter((g) => g.nextReview <= Date.now()).length;
    }
    if (selectedCat === STARRED_KEY) {
      return groups.filter((g) => g.isStarred && g.nextReview <= Date.now()).length;
    }
    if (selectedCat === UNCAT_KEY) return uncategorizedDue;
    return metas.find((m) => m.name === selectedCat)?.dueCount ?? 0;
  }, [groups, metas, selectedCat, uncategorizedDue]);

  const currentDetailIndex = detailGroupTerm
    ? filteredGroups.findIndex((g) => g.term.toLowerCase() === detailGroupTerm.toLowerCase())
    : -1;
  const activeDetailGroup = currentDetailIndex >= 0 ? filteredGroups[currentDetailIndex] : null;

  const toggleSelectTerm = (term: string, idx: number, shiftKey: boolean) => {
    setSelectedTerms((prev) => {
      const next = new Set(prev);
      if (shiftKey && lastClickedIdxRef.current !== null && lastClickedIdxRef.current !== idx) {
        const start = Math.min(lastClickedIdxRef.current, idx);
        const end = Math.max(lastClickedIdxRef.current, idx);
        for (let i = start; i <= end; i++) {
          next.add(filteredGroups[i].term);
        }
      } else {
        if (next.has(term)) next.delete(term);
        else next.add(term);
      }
      lastClickedIdxRef.current = idx;
      return next;
    });
  };

  const handleBatchMove = async (targetCat: string) => {
    if (!onBatchUpdateTermsCategory || selectedTerms.size === 0) return;
    const terms = Array.from(selectedTerms);
    const prevSnapshot = terms.map((term) => {
      const g = groups.find((x) => x.term === term);
      return { term, cat: g?.category || '未分類' };
    });
    await Promise.resolve(onBatchUpdateTermsCategory(terms, targetCat));
    setSelectedTerms(new Set());
    setIsBatchMode(false);
    setUndoMove({ prevCategories: prevSnapshot, target: targetCat });
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = window.setTimeout(() => setUndoMove(null), 5000);
  };

  const handleUndoMove = async () => {
    if (!undoMove || !onBatchUpdateTermsCategory) return;
    const byCat = new Map<string, string[]>();
    undoMove.prevCategories.forEach(({ term, cat }) => {
      const arr = byCat.get(cat) || [];
      arr.push(term);
      byCat.set(cat, arr);
    });
    for (const [cat, terms] of byCat.entries()) {
      await Promise.resolve(onBatchUpdateTermsCategory(terms, cat));
    }
    setUndoMove(null);
  };

  const handleMergeCategory = async (source: string, target: string) => {
    if (!onBatchUpdateTermsCategory || !onDeleteCategory) return;
    const { movedTerms } = await executeSafeCategoryMerge({
      sourceCategory: source,
      targetCategory: target,
      words,
      onBatchUpdateTermsCategory,
      onDeleteCategory
    });
    if (selectedCat === source) setSelectedCat(target);
    onShowToast?.(t('toast.category_merged', { from: source, to: target, count: movedTerms.length }));
  };

  const levelTone = (lvl: number): 'neutral' | 'warn' | 'accent' | 'success' => {
    if (lvl >= 3) return 'success';
    if (lvl === 2) return 'accent';
    if (lvl === 1) return 'warn';
    return 'neutral';
  };

  const renderCategoryList = (onPick?: () => void) => (
    <div className="space-y-4">
      {/* System views */}
      <div className="space-y-0.5">
        <SidebarItem
          active={selectedCat === 'all'}
          icon={<Layers className="w-3.5 h-3.5" />}
          label={t('cat.all')}
          count={totalUnique}
          onClick={() => {
            setSelectedCat('all');
            onPick?.();
          }}
        />
        <SidebarItem
          active={selectedCat === STARRED_KEY}
          icon={<Star className="w-3.5 h-3.5" />}
          label={t('cat.starred')}
          count={starredCount}
          onClick={() => {
            setSelectedCat(STARRED_KEY);
            onPick?.();
          }}
        />
        <SidebarItem
          active={selectedCat === UNCAT_KEY}
          icon={<Inbox className="w-3.5 h-3.5" />}
          label={t('cat.uncategorized')}
          count={uncategorizedCount}
          onClick={() => {
            setSelectedCat(UNCAT_KEY);
            onPick?.();
          }}
        />
      </div>

      {/* User categories with '/' virtual hierarchy */}
      <div className="space-y-1">
        <div className="flex items-center justify-between px-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            {t('cat.my_categories')}
          </span>
          <button
            type="button"
            onClick={() => {
              onPick?.();
              if (onOpenCategoryManager) onOpenCategoryManager();
              else setIsCatManagerOpen(true);
            }}
            aria-label={t('cat.manage')}
            title={t('cat.manage')}
            className="vm-btn-ghost vm-hit-44 min-w-[28px] min-h-[28px]"
          >
            <FolderCog className="w-3.5 h-3.5" />
          </button>
        </div>

        {metas.length === 0 ? (
          <div className="px-2 py-2 space-y-2">
            <p className="text-xs text-ink-muted leading-relaxed">{t('cat.no_categories')}</p>
            {onAddCategory && (
              <div className="space-y-1">
                <span className="text-[11px] text-ink-muted">{t('cat.apply_templates')}</span>
                <div className="flex flex-wrap gap-1">
                  {(lang === 'en'
                    ? ['TV Shows', 'Daily Slang', 'Work']
                    : ['美劇 / 影集', '日常口語', '商務職場']
                  ).map((tpl) => (
                    <button
                      key={tpl}
                      type="button"
                      onClick={() => onAddCategory(tpl)}
                      className="vm-chip px-2 py-1 text-[11px] cursor-pointer"
                    >
                      + {tpl}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-0.5">
            {visibleGroupsByRoot.map(([root, items]) => {
              const color = getCategoryColor(root);
              const isNested = items.length > 1 || items[0].name.includes('/');
              if (!isNested) {
                const m = items[0];
                return (
                  <SidebarItem
                    key={m.name}
                    active={selectedCat === m.name}
                    dotColor={color.dot}
                    label={m.name}
                    count={m.count}
                    onClick={() => {
                      setSelectedCat(m.name);
                      onPick?.();
                    }}
                  />
                );
              }
              return (
                <div key={root} className="space-y-0.5 pt-1">
                  <div className="flex items-center gap-2 px-2 py-1 text-xs font-medium text-ink-muted">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color.dot }} />
                    <span className="truncate">{root}</span>
                  </div>
                  <div className="pl-3 space-y-0.5 border-l border-border-subtle ml-3">
                    {items.map((m) => (
                      <SidebarItem
                        key={m.name}
                        active={selectedCat === m.name}
                        label={m.label}
                        count={m.count}
                        onClick={() => {
                          setSelectedCat(m.name);
                          onPick?.();
                        }}
                      />
                    ))}
                  </div>
                </div>
              );
            })}

            {(hiddenEmptyCount > 0 || !hideEmptyCats) && metas.some((m) => m.count === 0) && (
              <button
                type="button"
                onClick={() => setHideEmptyCats((v) => !v)}
                className="w-full text-left px-2 py-1.5 text-xs text-ink-muted hover:text-ink transition cursor-pointer"
              >
                {hideEmptyCats
                  ? `${t('list.show_empty_cats')} (${hiddenEmptyCount})`
                  : t('list.hide_empty_cats')}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="w-full max-w-6xl mx-auto">
      {/* Main Content (single category sidebar now lives in DesktopSidebar — A3) */}
      <div className="w-full min-w-0 space-y-4">
        {/* Category Header + Study CTA */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            {/* Mobile Single 48px Category Trigger (opens Bottom Sheet) */}
            <button
              type="button"
              onClick={() => setMobileCatSheetOpen(true)}
              className="lg:hidden vm-btn-secondary min-h-[48px] px-3.5 text-sm max-w-[65vw]"
            >
              <span className="truncate">{activeCategoryLabel}</span>
              <span className="text-xs text-ink-muted tabular-nums">{filteredGroups.length}</span>
              <ChevronDown className="w-4 h-4 shrink-0 text-ink-muted" />
            </button>
            <BotanicalSprig
              variant="small"
              className="lg:hidden w-8 h-6 shrink-0 opacity-90"
            />

            <h1 className="hidden lg:flex items-center gap-2 font-serif text-2xl font-medium tracking-[-0.015em] text-ink min-w-0">
              <span className="relative inline-block truncate pb-0.5">
                <span className="truncate">{activeCategoryLabel}</span>
                <BrushUnderline className="absolute left-0 -bottom-1 w-full h-3" />
              </span>
              <BotanicalSprig
                variant="small"
                className="w-9 h-7 -mt-0.5 shrink-0 opacity-90"
              />
              <span className="font-sans text-sm font-normal text-ink-muted tabular-nums shrink-0">{filteredGroups.length}</span>
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onStudyCategory && filteredGroups.length > 0 && (
              <button
                type="button"
                onClick={() => onStudyCategory(selectedCat)}
                className="vm-btn-secondary min-h-[44px] sm:min-h-[34px] px-3 text-xs"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{t('cat.study_this')}</span>
                {activeCategoryDue > 0 && (
                  <span className="text-accent-text tabular-nums">({activeCategoryDue})</span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onOpenAdd(
                  undefined,
                  selectedCat !== 'all' && selectedCat !== STARRED_KEY ? selectedCat : undefined
                )
              }
              className="hidden lg:inline-flex vm-btn-primary min-h-[34px] px-3 text-xs"
            >
              <Plus className="w-4 h-4" />
              <span>{t('nav.add_word')}</span>
            </button>
          </div>
        </div>

        {/* Uncategorized inbox guidance */}
        {selectedCat === UNCAT_KEY && filteredGroups.length > 0 && (
          <div className="p-3 rounded-lg bg-surface-subtle border border-border-subtle text-xs text-ink-secondary">
            {t('list.inbox_hint')}
          </div>
        )}

        {/* Undo banner after batch category move */}
        {undoMove && (
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-surface-elevated border border-border-strong text-xs animate-enter">
            <span className="text-ink">
              {t('list.undo_move', {
                count: undoMove.prevCategories.length,
                name: undoMove.target === '未分類' ? t('cat.uncategorized_short') : undoMove.target
              })}
            </span>
            <button
              type="button"
              onClick={handleUndoMove}
              className="vm-btn-secondary min-h-[32px] px-3 text-xs"
            >
              {t('common.undo')}
            </button>
          </div>
        )}

        {/* Search & Filters — hidden when library is empty (A4) */}
        {words.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-end gap-1.5 px-0.5 text-ink-muted">
            <span className="font-hand text-base sm:text-lg leading-snug">
              {t('list.collection_note')}
            </span>
            <CurvedArrow className="w-5 h-3 shrink-0 opacity-70" />
          </div>
          <div className="space-y-2 sm:space-y-0 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
          {/* Row 1 on mobile: search + multi-select */}
          <div className="flex items-center gap-2 sm:flex-1 sm:min-w-[200px]">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('list.search_placeholder')}
                className="vm-input w-full pl-9 pr-3 min-h-[44px] sm:min-h-[36px] text-base sm:text-sm"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setIsBatchMode((v) => !v);
                setSelectedTerms(new Set());
                lastClickedIdxRef.current = null;
              }}
              className={`sm:hidden shrink-0 min-h-[44px] px-3 text-xs whitespace-nowrap ${
                isBatchMode ? 'vm-btn-primary' : 'vm-btn-secondary'
              }`}
            >
              {isBatchMode ? t('list.batch_exit') : t('list.batch_select')}
            </button>
          </div>

          {/* Row 2 on mobile: single Filters popover + Sort */}
          <div className="flex sm:hidden items-center gap-2">
            <div ref={mobileFilterRef} className="relative">
              <button
                ref={mobileFilterBtnRef}
                type="button"
                aria-expanded={mobileFilterOpen}
                onClick={() => setMobileFilterOpen((v) => !v)}
                className={`min-h-[40px] px-3 text-xs whitespace-nowrap ${
                  activeFilterCount > 0 ? 'vm-chip vm-chip-active inline-flex items-center gap-1.5' : 'vm-btn-secondary'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span>{t('list.filters_btn')}</span>
                {activeFilterCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-accent text-accent-contrast text-[10px] font-semibold leading-none tabular-nums">
                    {activeFilterCount}
                  </span>
                )}
              </button>

              {mobileFilterOpen &&
                mobileFilterPos &&
                typeof document !== 'undefined' &&
                createPortal(
                  <div
                    ref={mobileFilterPopoverRef}
                    data-vm-popover-open="true"
                    className="p-3 rounded-xl bg-surface-elevated border border-border-strong z-[90] space-y-3 animate-enter overflow-y-auto vm-scrollbar"
                    style={{
                      position: 'fixed',
                      left: `${mobileFilterPos.left}px`,
                      width: `${mobileFilterPos.width}px`,
                      maxHeight: `${mobileFilterPos.maxHeight}px`,
                      ...(mobileFilterPos.flipUp
                        ? { bottom: `${window.innerHeight - mobileFilterPos.top}px` }
                        : { top: `${mobileFilterPos.top}px` }),
                      boxShadow: 'var(--vm-shadow-menu)'
                    }}
                  >
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-ink-muted">{t('list.pos_all')}</label>
                      <select
                        aria-label={t('list.pos_all')}
                        value={posFilter}
                        onChange={(e) => setPosFilter(e.target.value)}
                        className="vm-input w-full px-2.5 text-xs cursor-pointer"
                      >
                        <option value="all">{t('list.pos_all')}</option>
                        {['n.', 'v.', 'adj.', 'adv.', 'phr.', 'other'].map((p) => (
                          <option key={p} value={p}>{p}</option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-ink-muted">{t('list.level_all')}</label>
                      <select
                        aria-label={t('list.level_all')}
                        value={levelFilter}
                        onChange={(e) => setLevelFilter(e.target.value)}
                        className="vm-input w-full px-2.5 text-xs cursor-pointer"
                      >
                        <option value="all">{t('list.level_all')}</option>
                        <option value="0">{t('level.0')}</option>
                        <option value="1">{t('level.1')}</option>
                        <option value="2">{t('level.2')}</option>
                        <option value="3">{t('level.3')}</option>
                      </select>
                    </div>

                    {activeFilterCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPosFilter('all');
                          setLevelFilter('all');
                          setMobileFilterOpen(false);
                        }}
                        className="vm-btn-ghost w-full min-h-[36px] text-xs text-accent-text"
                      >
                        {t('list.filters_clear')}
                      </button>
                    )}
                  </div>,
                  document.body
                )}
            </div>

            <select
              aria-label={t('list.sort_time')}
              value={sortBy}
              onChange={(e) => handleSortChange(e.target.value as SortKey)}
              className="vm-input flex-1 min-h-[40px] px-2.5 text-xs cursor-pointer"
            >
              <option value="time">{t('list.sort_time')}</option>
              <option value="alpha">{t('list.sort_alpha')}</option>
              <option value="levelAsc">{t('list.sort_level_asc')}</option>
              <option value="levelDesc">{t('list.sort_level_desc')}</option>
            </select>
          </div>

          {/* Desktop inline filters */}
          <select
            aria-label={t('list.pos_all')}
            value={posFilter}
            onChange={(e) => setPosFilter(e.target.value)}
            className="hidden sm:block vm-input px-2.5 pr-7 text-xs cursor-pointer shrink-0 w-auto whitespace-nowrap"
          >
            <option value="all">{t('list.pos_all')}</option>
            {['n.', 'v.', 'adj.', 'adv.', 'phr.', 'other'].map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>

          <select
            aria-label={t('list.level_all')}
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="hidden sm:block vm-input px-2.5 pr-7 text-xs cursor-pointer shrink-0 w-auto whitespace-nowrap"
          >
            <option value="all">{t('list.level_all')}</option>
            <option value="0">{t('level.0')}</option>
            <option value="1">{t('level.1')}</option>
            <option value="2">{t('level.2')}</option>
            <option value="3">{t('level.3')}</option>
          </select>

          <select
            aria-label={t('list.sort_time')}
            value={sortBy}
            onChange={(e) => handleSortChange(e.target.value as SortKey)}
            className="hidden sm:block vm-input px-2.5 pr-7 text-xs cursor-pointer shrink-0 w-auto whitespace-nowrap"
          >
            <option value="time">{t('list.sort_time')}</option>
            <option value="alpha">{t('list.sort_alpha')}</option>
            <option value="levelAsc">{t('list.sort_level_asc')}</option>
            <option value="levelDesc">{t('list.sort_level_desc')}</option>
          </select>

          <SegmentedControl
            ariaLabel={t('list.view_grid')}
            value={settings.listViewMode === 'list' ? 'list' : 'grid'}
            className="hidden sm:inline-flex shrink-0"
            options={[
              {
                value: 'grid',
                label: <LayoutGrid className="w-3.5 h-3.5" />,
                ariaLabel: t('list.view_grid'),
                title: t('list.view_grid')
              },
              {
                value: 'list',
                label: <ListIcon className="w-3.5 h-3.5" />,
                ariaLabel: t('list.view_list'),
                title: t('list.view_list')
              }
            ]}
            onChange={(v) => onUpdateSettings({ listViewMode: v as 'grid' | 'list' })}
          />

          <button
            type="button"
            onClick={() => {
              setIsBatchMode((v) => !v);
              setSelectedTerms(new Set());
              lastClickedIdxRef.current = null;
            }}
            className={`hidden sm:inline-flex min-h-[36px] px-3 text-xs ${
              isBatchMode ? 'vm-btn-primary' : 'vm-btn-secondary'
            }`}
          >
            {isBatchMode ? t('list.batch_exit') : t('list.batch_select')}
          </button>
        </div>
        </div>
        )}

        {/* Content */}
        {words.length === 0 ? (
          <div className="vm-quote-card relative pt-9 pb-7 px-6 sm:px-8 mt-2 text-center space-y-4 overflow-visible">
            <WashiTape
              variant={dailyDecor.washiVariant}
              className={`absolute -top-2.5 left-1/2 -translate-x-1/2 w-20 sm:w-24 h-5 sm:h-6 ${dailyDecor.washiRotateClass} z-10`}
            />
            <BotanicalSprig
              variant="branch"
              className="pointer-events-none select-none absolute right-2 bottom-2 w-12 h-16 sm:w-14 sm:h-20 opacity-45"
            />
            <div className="relative z-[1] flex flex-col items-center space-y-3">
              <DailyMarginalia
                id={dailyDecor.doodleId}
                className="w-16 h-14 sm:w-20 sm:h-16 mx-auto"
              />
              <div className="space-y-1.5 max-w-md mx-auto">
                <h2 className="font-serif text-xl sm:text-2xl font-medium text-ink">
                  {t('list.empty_title')}
                </h2>
                <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
                  {t('list.empty_desc')}
                </p>
              </div>
              <div className="inline-flex items-center gap-1.5 text-ink-secondary">
                <span className="font-hand text-lg sm:text-xl leading-snug">
                  {t('list.empty_note')}
                </span>
                <CurvedArrow className="w-6 h-3.5 shrink-0 opacity-75" />
              </div>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => onOpenAdd()}
                  className="vm-btn-primary min-h-[44px] sm:min-h-[38px] px-4 text-sm"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t('home.empty_cta')}</span>
                </button>
              </div>
            </div>
          </div>
        ) : filteredGroups.length === 0 ? (
          <EmptyState
            icon={<Search className="w-5 h-5" />}
            title={t('list.empty_filter_title')}
            description={t('list.empty_filter_desc')}
            action={
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setPosFilter('all');
                  setLevelFilter('all');
                  setSelectedCat('all');
                }}
                className="vm-btn-secondary min-h-[44px] sm:min-h-[36px] px-4 text-sm"
              >
                {t('list.empty_filter_reset')}
              </button>
            }
          />
        ) : settings.listViewMode === 'list' ? (
          /* Warm Paper Table View */
          <div className="relative pt-1">
            <WashiTape
              variant={dailyDecor.washiVariant}
              className={`absolute -top-2 right-6 w-16 h-4 ${dailyDecor.washiRotateClass} z-10`}
            />
            <div className="vm-journal-card overflow-x-auto vm-scrollbar">
            <div className="hidden md:grid grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)_minmax(110px,150px)_auto_auto] gap-3 px-4 py-2 border-b border-border-subtle text-[11px] font-semibold uppercase tracking-wider text-ink-muted bg-surface-subtle/60 rounded-t-xl">
              <div className="flex items-center gap-2">
                {isBatchMode && (
                  <button
                    type="button"
                    aria-label={t('list.batch_select_all')}
                    onClick={() => {
                      if (selectedTerms.size === filteredGroups.length) setSelectedTerms(new Set());
                      else setSelectedTerms(new Set(filteredGroups.map((g) => g.term)));
                    }}
                    className="cursor-pointer text-ink-muted hover:text-ink"
                  >
                    {selectedTerms.size === filteredGroups.length ? (
                      <CheckSquare className="w-4 h-4 text-accent-text" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>
                )}
                <span>{t('list.col_word')}</span>
              </div>
              <span>{t('list.col_meaning')}</span>
              <span>{t('list.col_category')}</span>
              <span className="w-16">{t('list.col_level')}</span>
              <span className="w-16" />
            </div>

            <div className="divide-y divide-border-subtle">
              {filteredGroups.map((g, idx) => {
                const primary = getWordDisplayDef(g.entries[0], lang);
                const selected = selectedTerms.has(g.term);
                return (
                  <div
                    key={g.term}
                    onClick={(e) => {
                      if (isBatchMode) toggleSelectTerm(g.term, idx, e.shiftKey);
                      else setDetailGroupTerm(g.term);
                    }}
                    className={`grid grid-cols-[1fr_auto] md:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)_minmax(110px,150px)_auto_auto] items-center gap-3 px-4 py-3 hover:bg-surface-subtle/80 transition cursor-pointer ${
                      selected ? 'bg-accent-soft/40' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {isBatchMode && (
                        <span className="shrink-0 text-ink-muted">
                          {selected ? <CheckSquare className="w-4 h-4 text-accent-text" /> : <Square className="w-4 h-4" />}
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-ink truncate">{g.term}</div>
                        {g.phonetic && (
                          <div className="text-xs font-mono text-ink-muted truncate">{g.phonetic}</div>
                        )}
                        <div className="md:hidden text-xs text-ink-secondary truncate mt-0.5">{primary}</div>
                      </div>
                    </div>

                    <div className="hidden md:flex items-center gap-2 min-w-0">
                      <Badge tone="neutral">{g.entries[0].pos}</Badge>
                      <span className="text-sm text-ink-secondary truncate">{primary}</span>
                    </div>

                    {/* Desktop 1-step inline category switch */}
                    <div className="hidden md:block">
                      {onUpdateTermCategory ? (
                        <CategoryCombobox
                          compact
                          value={g.category || '未分類'}
                          onChange={(cat) => onUpdateTermCategory(g.term, cat)}
                          categories={categories}
                          metas={metas}
                          onCreateCategory={onAddCategory}
                          ariaLabel={t('cat.change_category')}
                        />
                      ) : (
                        <Badge tone="neutral">
                          {g.category || t('cat.uncategorized_short')}
                        </Badge>
                      )}
                    </div>

                    <div className="hidden md:block">
                      <Badge tone={levelTone(g.minLevel)}>
                        {t(`level.${Math.min(3, Math.max(0, g.minLevel))}` as any)}
                      </Badge>
                    </div>

                    <div className="flex items-center justify-end gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          speakWithSettings(g.term, settings);
                        }}
                        aria-label={t('list.speak')}
                        className="vm-btn-ghost min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px]"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                      {onToggleStarTerm && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleStarTerm(g.term);
                          }}
                          aria-label={t('list.toggle_star')}
                          className={`hidden sm:inline-flex vm-btn-ghost min-w-[32px] min-h-[32px] ${
                            g.isStarred ? 'text-warn' : ''
                          }`}
                        >
                          <Star className={`w-4 h-4 ${g.isStarred ? 'fill-current' : ''}`} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          </div>
        ) : (
          /* Clean Notion Card Grid */
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 pt-1">
            {filteredGroups.map((g, idx) => {
              const primary = getWordDisplayDef(g.entries[0], lang);
              const secondary = getWordSecondaryDef(g.entries[0], lang);
              const selected = selectedTerms.has(g.term);
              return (
                <div
                  key={g.term}
                  onClick={(e) => {
                    if (isBatchMode) toggleSelectTerm(g.term, idx, e.shiftKey);
                    else setDetailGroupTerm(g.term);
                  }}
                  className={`relative vm-journal-card vm-card-interactive p-4 flex flex-col gap-2.5 cursor-pointer ${
                    selected ? 'border-accent bg-accent-soft/30' : ''
                  }`}
                >
                  {idx === 0 && (
                    <WashiTape
                      variant={dailyDecor.washiVariant}
                      className={`absolute -top-2 left-1/2 -translate-x-1/2 w-16 h-4 ${dailyDecor.washiRotateClass} z-10`}
                    />
                  )}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      {isBatchMode && (
                        <span className="mt-0.5 shrink-0 text-ink-muted">
                          {selected ? <CheckSquare className="w-4 h-4 text-accent-text" /> : <Square className="w-4 h-4" />}
                        </span>
                      )}
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold text-ink break-words leading-snug">{g.term}</h3>
                        {g.phonetic && (
                          <p className="text-xs font-mono text-ink-muted mt-0.5 truncate">{g.phonetic}</p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0 -mr-1.5 -mt-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          speakWithSettings(g.term, settings);
                        }}
                        aria-label={t('list.speak')}
                        className="vm-btn-ghost min-w-[40px] min-h-[40px] sm:min-w-[30px] sm:min-h-[30px]"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                      {onToggleStarTerm && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleStarTerm(g.term);
                          }}
                          aria-label={t('list.toggle_star')}
                          className={`vm-btn-ghost min-w-[40px] min-h-[40px] sm:min-w-[30px] sm:min-h-[30px] ${
                            g.isStarred ? 'text-warn' : ''
                          }`}
                        >
                          <Star className={`w-4 h-4 ${g.isStarred ? 'fill-current' : ''}`} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex items-start gap-1.5">
                      <Badge tone="neutral" className="shrink-0 mt-0.5">{g.entries[0].pos}</Badge>
                      <p className="text-sm text-ink-secondary leading-relaxed line-clamp-2 break-words">
                        {primary}
                      </p>
                    </div>
                    {secondary && (
                      <p className="text-xs text-ink-muted truncate">{secondary}</p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-border-subtle flex items-center justify-between gap-2">
                    <div className="hidden md:block min-w-0">
                      {onUpdateTermCategory ? (
                        <CategoryCombobox
                          compact
                          value={g.category || '未分類'}
                          onChange={(cat) => onUpdateTermCategory(g.term, cat)}
                          categories={categories}
                          metas={metas}
                          onCreateCategory={onAddCategory}
                          ariaLabel={t('cat.change_category')}
                        />
                      ) : (
                        <Badge tone="neutral">{g.category || t('cat.uncategorized_short')}</Badge>
                      )}
                    </div>
                    <span className="md:hidden text-xs text-ink-muted truncate">
                      {g.category || t('cat.uncategorized_short')}
                    </span>
                    <Badge tone={levelTone(g.minLevel)}>
                      {t(`level.${Math.min(3, Math.max(0, g.minLevel))}` as any)}
                    </Badge>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Floating Batch Action Bar (hides Floating AI automatically via onBatchBarChange!) */}
      {isBatchMode && selectedTerms.size > 0 && (
        <div
          className="vm-concentric fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-[60] max-w-[94vw] px-3 bg-surface-elevated border border-border-strong flex flex-wrap items-center gap-2.5 animate-enter"
          style={{
            '--vm-r-inner': '8px',
            '--vm-pad': '8px',
            boxShadow: 'var(--vm-shadow-menu)'
          } as React.CSSProperties}
        >
          <span className="text-xs font-semibold text-ink tabular-nums px-1">
            {t('list.batch_selected', { count: selectedTerms.size })}
          </span>
          {onBatchUpdateTermsCategory && (
            <CategoryCombobox
              value="未分類"
              onChange={handleBatchMove}
              categories={categories}
              metas={metas}
              onCreateCategory={onAddCategory}
              placeholder={t('list.batch_move')}
              ariaLabel={t('list.batch_move')}
            />
          )}
          {onBatchDeleteGroups && (
            <button
              type="button"
              onClick={() =>
                onBatchDeleteGroups(Array.from(selectedTerms), () => {
                  setSelectedTerms(new Set());
                  setIsBatchMode(false);
                })
              }
              className="vm-btn-danger vm-concentric-inner min-h-[40px] sm:min-h-[34px] px-3 text-xs"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('common.delete')}</span>
            </button>
          )}
        </div>
      )}

      {/* Mobile Category Bottom Sheet (portaled above MobileNav & FloatingAI!) */}
      {mobileCatSheetOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] lg:hidden flex items-end vm-backdrop-strong animate-enter"
            onClick={() => setMobileCatSheetOpen(false)}
          >
            <div
              ref={mobileSheetRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-label={t('cat.choose_category')}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-h-[80dvh] rounded-t-2xl bg-surface-elevated border-t border-border-strong flex flex-col pb-safe focus:outline-none"
              style={{ boxShadow: 'var(--vm-shadow-menu)' }}
            >
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-border-subtle">
                <span className="text-sm font-semibold text-ink">{t('cat.choose_category')}</span>
                <button
                  type="button"
                  aria-label={t('common.close')}
                  onClick={() => setMobileCatSheetOpen(false)}
                  className="vm-btn-ghost min-w-[44px] min-h-[44px] -mr-2"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto vm-scrollbar px-4 py-3 pb-6">
                {renderCategoryList(() => setMobileCatSheetOpen(false))}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Category Manager Modal */}
      {onAddCategory && onRenameCategory && onDeleteCategory && (
        <CategoryManagerModal
          isOpen={isCatManagerOpen}
          onClose={() => setIsCatManagerOpen(false)}
          categories={categories}
          words={words}
          onAddCategory={onAddCategory}
          onRenameCategory={onRenameCategory}
          onDeleteCategory={onDeleteCategory}
          onMergeCategory={onBatchUpdateTermsCategory ? handleMergeCategory : undefined}
        />
      )}

      {/* Word Detail Modal (2-step mobile category switcher!) */}
      <WordDetailModal
        group={activeDetailGroup}
        isOpen={Boolean(activeDetailGroup)}
        onClose={() => setDetailGroupTerm(null)}
        settings={settings}
        allWords={words}
        categories={categories}
        onAddCategory={onAddCategory}
        onUpdateTermCategory={onUpdateTermCategory}
        onEditWord={(w) => {
          setDetailGroupTerm(null);
          onEditWord(w);
        }}
        onDeleteGroup={(term) => {
          setDetailGroupTerm(null);
          onDeleteGroup(term);
        }}
        onDeleteSingleWord={onDeleteSingleWord}
        onAddWords={onAddWords}
        onUpdateWordGroup={onUpdateWordGroup}
        onToggleStarTerm={onToggleStarTerm}
        onOpenCambridge={onOpenCambridge}
        hasPrev={currentDetailIndex > 0}
        hasNext={currentDetailIndex >= 0 && currentDetailIndex < filteredGroups.length - 1}
        currentIndex={currentDetailIndex >= 0 ? currentDetailIndex : undefined}
        totalCount={filteredGroups.length}
        onPrevWord={() => {
          if (currentDetailIndex > 0) setDetailGroupTerm(filteredGroups[currentDetailIndex - 1].term);
        }}
        onNextWord={() => {
          if (currentDetailIndex >= 0 && currentDetailIndex < filteredGroups.length - 1) {
            setDetailGroupTerm(filteredGroups[currentDetailIndex + 1].term);
          }
        }}
      />
    </div>
  );
};

const SidebarItem: React.FC<{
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
    className={`w-full flex items-center justify-between gap-2 px-2.5 min-h-[40px] lg:min-h-[32px] rounded-lg text-xs font-medium text-left transition cursor-pointer ${
      active
        ? 'bg-surface-hover text-ink font-semibold'
        : 'text-ink-secondary hover:bg-surface-hover/60 hover:text-ink'
    }`}
  >
    <span className="inline-flex items-center gap-2 min-w-0">
      {icon && <span className={active ? 'text-accent-text' : 'text-ink-muted'}>{icon}</span>}
      {dotColor && (
        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: dotColor }} />
      )}
      <span className="truncate">{label}</span>
    </span>
    <span className="text-[11px] text-ink-muted tabular-nums shrink-0">{count}</span>
  </button>
);
