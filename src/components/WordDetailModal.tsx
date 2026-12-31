import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  Volume2,
  BookOpen,
  Edit2,
  Trash2,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Plus,
  Check,
  Star
} from 'lucide-react';
import { WordGroup, Word, POS, AppSettings } from '../types';
import { speakWithSettings } from '../services/tts';
import { getWordDisplayDef, getWordSecondaryDef } from '../utils/wordLang';
import { storage } from '../services/storage';
import { normalizePos } from '../utils/pos';
import { isSameMeaning } from '../utils/meaningDedupe';
import { fetchWithTimeout, isAbortError } from '../utils/aiFetch';
import { useDialogA11y } from '../utils/useDialogA11y';
import { useI18n } from '../i18n';
import { buildCategoryMetas } from '../utils/categoryHelpers';
import { AILoadingStatus } from './AILoadingStatus';
import { CategoryCombobox } from './CategoryCombobox';
import { Badge, DictSourceBadge, DictSourceMeta } from './ui';

interface WordDetailModalProps {
  group: WordGroup | null;
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  allWords?: Word[];
  categories?: string[];
  onAddCategory?: (name: string) => void;
  onUpdateTermCategory?: (term: string, category: string) => void;
  onEditWord: (word: Word) => void;
  onDeleteGroup: (term: string) => void;
  onDeleteSingleWord?: (wordId: string, term: string, defSnippet?: string) => void;
  onAddWords?: (newWords: Partial<Word>[]) => void;
  onUpdateWordGroup?: (oldTerm: string, updatedList: Partial<Word>[]) => void;
  onToggleStarTerm?: (term: string) => void;
  onOpenCambridge: (word: string) => void;
  onPrevWord?: () => void;
  onNextWord?: () => void;
  hasPrev?: boolean;
  hasNext?: boolean;
  currentIndex?: number;
  totalCount?: number;
}

interface DiscoveredMeaning {
  pos: POS;
  def: string;
  defEn?: string;
  ex?: string;
}

export const WordDetailModal: React.FC<WordDetailModalProps> = ({
  group,
  isOpen,
  onClose,
  settings,
  allWords = [],
  categories = [],
  onAddCategory,
  onUpdateTermCategory,
  onEditWord,
  onDeleteGroup,
  onDeleteSingleWord,
  onAddWords,
  onToggleStarTerm,
  onOpenCambridge,
  onPrevWord,
  onNextWord,
  hasPrev = false,
  hasNext = false,
  currentIndex,
  totalCount
}) => {
  const { t, lang } = useI18n();
  const dialogRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [isAiLoading, setIsAiLoading] = useState(false);
  const [discovered, setDiscovered] = useState<DiscoveredMeaning[]>([]);
  const [sourceMeta, setSourceMeta] = useState<DictSourceMeta | null>(null);
  const [aiQueried, setAiQueried] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [addedIndices, setAddedIndices] = useState<Record<number, boolean>>({});

  useDialogA11y(isOpen && Boolean(group), onClose, dialogRef);

  const { metas } = useMemo(() => buildCategoryMetas(categories, allWords), [categories, allWords]);

  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsAiLoading(false);
    setDiscovered([]);
    setSourceMeta(null);
    setAiQueried(false);
    setAiError(null);
    setAddedIndices({});
  }, [group?.term, isOpen]);

  useEffect(() => {
    if (!isOpen || !group) return;
    const onKey = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.key === 'ArrowLeft' && hasPrev && onPrevWord) onPrevWord();
      if (e.key === 'ArrowRight' && hasNext && onNextWord) onNextWord();
      if (e.key === ' ') {
        e.preventDefault();
        speakWithSettings(group.term, settings);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, group, hasPrev, hasNext, onPrevWord, onNextWord, settings]);

  if (!isOpen || !group) return null;

  const currentCategory = group.category || '未分類';

  const handleExploreMore = async () => {
    if (isAiLoading) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setIsAiLoading(true);
    setAiError(null);
    try {
      const local = storage.getLocalSettings(storage.getCurrentUser()?.uid);
      const apiKey = settings.geminiApiKey || local?.geminiApiKey;
      const mwApiKey = settings.merriamWebsterApiKey || local?.merriamWebsterApiKey;
      const res = await fetchWithTimeout('/api/ai/word-all-meanings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { 'x-gemini-api-key': apiKey } : {}),
          ...(mwApiKey ? { 'x-mw-api-key': mwApiKey } : {})
        },
        body: JSON.stringify({ term: group.term, apiKey, mwApiKey }),
        timeoutMs: 30000,
        externalSignal: ctrl.signal
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || t('error.unknown'));
      const meanings: DiscoveredMeaning[] = Array.isArray(data?.meanings)
        ? data.meanings.map((m: any) => ({
            pos: normalizePos(m.pos) || 'n.',
            def: (m.def || '').trim(),
            defEn: m.defEn ? String(m.defEn).trim() : undefined,
            ex: m.ex ? String(m.ex).trim() : undefined
          })).filter((m: DiscoveredMeaning) => m.def || m.defEn)
        : [];
      setDiscovered(meanings);
      setSourceMeta({
        source: data?.source,
        sourceLabel: data?.sourceLabel,
        dictionaryEdition: data?.dictionaryEdition,
        translationProvider: data?.translationProvider,
        mwFallbackReason: data?.mwFallbackReason,
        inflectedBase: data?.inflectedBase
      });
      setAiQueried(true);
    } catch (err: any) {
      if (!isAbortError(err)) {
        setAiError(err?.message || t('error.unknown'));
      }
    } finally {
      setIsAiLoading(false);
    }
  };

  const levelTone = (lvl: number): 'neutral' | 'warn' | 'accent' | 'success' => {
    if (lvl >= 3) return 'success';
    if (lvl === 2) return 'accent';
    if (lvl === 1) return 'warn';
    return 'neutral';
  };

  const formatNextReview = (ts: number) => {
    const diff = ts - Date.now();
    if (diff <= 0) return t('detail.due_now');
    const days = Math.max(1, Math.ceil(diff / 86400000));
    return t('detail.in_days', { days });
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 vm-backdrop animate-enter"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={group.term}
        onClick={(e) => e.stopPropagation()}
        className="vm-modal-surface max-w-xl w-full max-h-[90dvh] flex flex-col rounded-b-none rounded-t-2xl sm:rounded-xl pb-safe sm:pb-0 focus:outline-none"
      >
        {/* Top Bar: Nav + Actions */}
        <div className="flex items-center justify-between gap-2 px-5 py-3 border-b border-border-subtle shrink-0">
          <div className="flex items-center gap-1">
            {(hasPrev || hasNext) && (
              <>
                <button
                  type="button"
                  disabled={!hasPrev}
                  onClick={onPrevWord}
                  aria-label={t('detail.prev')}
                  className="vm-btn-ghost min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px]"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                {currentIndex !== undefined && totalCount !== undefined && (
                  <span className="text-xs text-ink-muted tabular-nums px-1">
                    {currentIndex + 1} / {totalCount}
                  </span>
                )}
                <button
                  type="button"
                  disabled={!hasNext}
                  onClick={onNextWord}
                  aria-label={t('detail.next')}
                  className="vm-btn-ghost min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px]"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="vm-btn-ghost min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] -mr-2"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto vm-scrollbar px-5 py-5 space-y-5">
          {/* Term Header */}
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-serif text-2xl sm:text-3xl font-semibold tracking-[-0.015em] text-ink break-words">
                  {group.term}
                </h2>
                {group.phonetic && (
                  <p className="text-sm font-mono text-ink-muted mt-1">{group.phonetic}</p>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => speakWithSettings(group.term, settings)}
                  aria-label={t('list.speak')}
                  className="vm-btn-secondary min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px]"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
                {onToggleStarTerm && (
                  <button
                    type="button"
                    onClick={() => onToggleStarTerm(group.term)}
                    aria-label={t('list.toggle_star')}
                    className={`vm-btn-secondary min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] ${
                      group.isStarred ? 'text-warn bg-warn-soft border-transparent' : ''
                    }`}
                  >
                    <Star className={`w-4 h-4 ${group.isStarred ? 'fill-current' : ''}`} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenCambridge(group.term)}
                  aria-label={t('detail.cambridge')}
                  title={t('detail.cambridge')}
                  className="vm-btn-secondary min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px]"
                >
                  <BookOpen className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Category (2-step mobile friendly inline switcher!) & Status */}
            <div className="flex flex-wrap items-center gap-2">
              {onUpdateTermCategory ? (
                <CategoryCombobox
                  value={currentCategory}
                  onChange={(cat) => onUpdateTermCategory(group.term, cat)}
                  categories={categories}
                  metas={metas}
                  onCreateCategory={onAddCategory}
                  ariaLabel={t('cat.change_category')}
                />
              ) : (
                <Badge tone="neutral">
                  {currentCategory === '未分類' ? t('cat.uncategorized_short') : currentCategory}
                </Badge>
              )}
              <Badge tone={levelTone(group.minLevel)}>
                {t(`level.${Math.min(3, Math.max(0, group.minLevel))}` as any)}
              </Badge>
              <span className="text-xs text-ink-muted tabular-nums">
                {t('detail.next_review')}: {formatNextReview(group.nextReview)}
              </span>
            </div>
          </div>

          {/* Entries / Senses */}
          <div className="space-y-3">
            {group.entries.map((entry) => {
              const primary = getWordDisplayDef(entry, lang);
              const secondary = getWordSecondaryDef(entry, lang);
              return (
                <div
                  key={entry.id}
                  className="p-4 rounded-xl bg-surface-subtle border border-border-subtle space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <Badge tone="accent">{entry.pos}</Badge>
                      </div>
                      <p className="text-[15px] font-medium text-ink leading-relaxed break-words">
                        {primary}
                      </p>
                      {secondary && (
                        <p className="text-xs text-ink-secondary leading-relaxed break-words">
                          {secondary}
                        </p>
                      )}
                    </div>
                    {onDeleteSingleWord && group.entries.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteSingleWord(entry.id, group.term, primary)}
                        aria-label={t('detail.delete_sense')}
                        className="vm-btn-ghost hover:text-danger min-w-[40px] min-h-[40px] sm:min-w-[30px] sm:min-h-[30px] shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  {entry.ex && (
                    <blockquote className="pl-3 border-l-2 border-border-strong text-xs sm:text-sm text-ink-secondary leading-relaxed break-words">
                      {entry.ex}
                    </blockquote>
                  )}
                </div>
              );
            })}
          </div>

          {/* Explore Other Meanings (Honest I3 Source Badge!) */}
          {onAddWords && (
            <div className="pt-2 space-y-3">
              {!aiQueried && !isAiLoading && (
                <button
                  type="button"
                  onClick={handleExploreMore}
                  className="vm-btn-secondary w-full min-h-[44px] sm:min-h-[36px] text-xs"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t('detail.explore_more')}</span>
                </button>
              )}

              {isAiLoading && (
                <AILoadingStatus
                  label={t('detail.exploring')}
                  onCancel={() => {
                    abortRef.current?.abort();
                    setIsAiLoading(false);
                  }}
                  compact
                />
              )}

              {aiError && (
                <div className="p-3 rounded-lg bg-danger-soft text-danger text-xs">{aiError}</div>
              )}

              {aiQueried && (
                <div className="space-y-2.5">
                  {sourceMeta && <DictSourceBadge meta={sourceMeta} lang={lang} />}
                  <div className="space-y-2">
                    {discovered.map((m, idx) => {
                      const exists =
                        Boolean(addedIndices[idx]) ||
                        group.entries.some((e) =>
                          isSameMeaning(
                            { pos: e.pos, def: e.def, defEn: e.defEn },
                            { pos: m.pos, def: m.def, defEn: m.defEn }
                          )
                        );
                      return (
                        <div
                          key={idx}
                          className="p-3 rounded-lg border border-border-subtle bg-surface flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1 flex-1">
                            <Badge tone="neutral">{m.pos}</Badge>
                            <p className="text-xs sm:text-sm text-ink leading-relaxed">
                              {getWordDisplayDef(m, lang)}
                            </p>
                            {getWordSecondaryDef(m, lang) && (
                              <p className="text-xs text-ink-muted leading-relaxed">
                                {getWordSecondaryDef(m, lang)}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={exists}
                            onClick={() => {
                              onAddWords([
                                {
                                  term: group.term,
                                  pos: m.pos,
                                  def: m.def || m.defEn || '',
                                  defEn: m.defEn,
                                  ex: m.ex,
                                  category: currentCategory !== '未分類' ? currentCategory : undefined
                                }
                              ]);
                              setAddedIndices((prev) => ({ ...prev, [idx]: true }));
                            }}
                            className={`min-h-[38px] sm:min-h-[30px] px-2.5 text-xs shrink-0 rounded-lg inline-flex items-center gap-1 font-medium cursor-pointer ${
                              exists
                                ? 'bg-success-soft text-success cursor-default'
                                : 'vm-btn-secondary'
                            }`}
                          >
                            {exists ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                            <span>{exists ? t('detail.already_added') : t('detail.add_this_sense')}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-border-subtle bg-surface-subtle/50 rounded-b-xl flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onDeleteGroup(group.term)}
            className="vm-btn-danger min-h-[44px] sm:min-h-[36px] px-3 text-xs"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{t('detail.delete_word')}</span>
          </button>
          <button
            type="button"
            onClick={() => onEditWord(group.entries[0])}
            className="vm-btn-primary min-h-[44px] sm:min-h-[36px] px-4 text-xs"
          >
            <Edit2 className="w-3.5 h-3.5" />
            <span>{t('detail.edit_all')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
