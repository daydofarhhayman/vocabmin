import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Search,
  Sparkles,
  Plus,
  Trash2,
  Check,
  Loader2,
  Quote,
  RefreshCw,
  AlertCircle,
  BookOpen
} from 'lucide-react';
import { POS, Word } from '../types';
import { normalizePos } from '../utils/pos';
import { storage, getLocalDateString } from '../services/storage';
import { fetchWithTimeout, isAbortError } from '../utils/aiFetch';
import { useDialogA11y } from '../utils/useDialogA11y';
import { useI18n } from '../i18n';
import {
  buildCategoryMetas,
  loadLastCategory,
  saveLastCategory,
  loadBatchDraft,
  saveBatchDraft,
  parseTvDraftLines
} from '../utils/categoryHelpers';
import { CategoryCombobox } from './CategoryCombobox';
import { AILoadingStatus } from './AILoadingStatus';
import {
  Badge,
  DictSourceBadge,
  DictSourceMeta,
  AutoResizeTextarea,
  WashiTape,
  BrushUnderline,
  BotanicalSprig,
  DailyMarginalia,
  CurvedArrow
} from './ui';
import { getDailyPageDecor } from '../utils/dailyTheme';

interface AddWordModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddWords: (words: Partial<Word>[]) => void;
  lang: 'zh' | 'en';
  existingWords?: Word[];
  initialTerm?: string;
  initialCategory?: string;
  categories?: string[];
  onAddCategory?: (categoryName: string) => void;
  apiKey?: string;
  userUid?: string;
}

interface SenseDraft {
  checked: boolean;
  pos: POS;
  def: string;
  defEn?: string;
  ex: string;
}

interface BatchItem {
  term: string;
  note?: string;
  senses: { pos: POS; def: string; defEn?: string; ex?: string }[];
  selectedSenseIdx: number;
  customDef: string;
  customPos: POS;
  checked: boolean;
  existingCats: string[];
  notFound?: boolean;
}

const POS_OPTIONS: POS[] = ['n.', 'v.', 'adj.', 'adv.', 'phr.', 'other'];

export const AddWordModal: React.FC<AddWordModalProps> = ({
  isOpen,
  onClose,
  onAddWords,
  existingWords = [],
  initialTerm = '',
  initialCategory,
  categories = [],
  onAddCategory,
  apiKey: propApiKey,
  userUid
}) => {
  const { t, lang } = useI18n();
  const dailyDecor = useMemo(() => getDailyPageDecor(getLocalDateString(), 'addWord'), []);
  const effectiveUid = userUid ?? storage.getCurrentUser()?.uid;
  const dialogRef = useRef<HTMLDivElement>(null);
  const termInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [tab, setTab] = useState<'single' | 'batch'>('single');
  const [selectedCategory, setSelectedCategory] = useState<string>('未分類');

  // Single Quick Add state
  const [term, setTerm] = useState('');
  const [quote, setQuote] = useState('');
  const [showQuote, setShowQuote] = useState(false);
  const [phonetic, setPhonetic] = useState('');
  const [senses, setSenses] = useState<SenseDraft[]>([]);
  const [sourceMeta, setSourceMeta] = useState<DictSourceMeta | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  // Batch / TV Draft state
  const [batchText, setBatchText] = useState('');
  const [batchItems, setBatchItems] = useState<BatchItem[] | null>(null);
  const [isBatchLoading, setIsBatchLoading] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [batchError, setBatchError] = useState<string | null>(null);

  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const isDirty = useMemo(() => {
    if (tab === 'single') {
      return Boolean(
        term.trim() ||
          quote.trim() ||
          senses.some((s) => s.def.trim() || (s.defEn || '').trim() || s.ex.trim())
      );
    }
    return batchItems !== null;
  }, [tab, term, quote, senses, batchItems]);

  const parsedDraftCount = useMemo(() => parseTvDraftLines(batchText).length, [batchText]);
  const canSaveSingle = useMemo(
    () =>
      Boolean(
        term.trim() && senses.some((s) => s.checked && (s.def.trim() || s.defEn?.trim()))
      ),
    [term, senses]
  );

  const requestClose = () => {
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose();
  };

  useDialogA11y(isOpen, requestClose, dialogRef, { onEscape: requestClose });

  const { metas } = useMemo(
    () => buildCategoryMetas(categories, existingWords),
    [categories, existingWords]
  );

  // Map existing terms -> categories for instant duplicate detection
  const existingTermMap = useMemo(() => {
    const map = new Map<string, Set<string>>();
    existingWords.forEach((w) => {
      const k = (w.term || '').trim().toLowerCase();
      if (!k) return;
      const set = map.get(k) || new Set<string>();
      const cat = (w.category || '').trim() || '未分類';
      set.add(cat);
      map.set(k, set);
    });
    return map;
  }, [existingWords]);

  useEffect(() => {
    if (!isOpen) {
      abortRef.current?.abort();
      abortRef.current = null;
      return;
    }
    const initCat = initialCategory && initialCategory !== 'all' && initialCategory !== '__STARRED__'
      ? initialCategory
      : loadLastCategory(effectiveUid);
    setSelectedCategory(initCat || '未分類');
    setBatchText(loadBatchDraft(effectiveUid));
    setBatchItems(null);
    setBatchError(null);
    setErrorMsg(null);
    setSavedBanner(null);
    setConfirmDiscard(false);

    if (initialTerm) {
      setTerm(initialTerm);
      setTab('single');
    } else {
      setTerm('');
    }
    setQuote('');
    setPhonetic('');
    setSenses([]);
    setSourceMeta(null);

    const timer = window.setTimeout(() => termInputRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [isOpen, initialTerm, initialCategory, effectiveUid]);

  // Persist batch draft automatically (zero race conditions, cleared on logout!)
  useEffect(() => {
    if (!isOpen) return;
    saveBatchDraft(batchText, effectiveUid);
  }, [batchText, effectiveUid, isOpen]);

  if (!isOpen) return null;

  const handleCategoryChange = (cat: string) => {
    setSelectedCategory(cat);
    saveLastCategory(cat, effectiveUid);
  };

  const getApiHeaders = () => {
    const local = storage.getLocalSettings(effectiveUid);
    const apiKey = propApiKey || local?.geminiApiKey;
    const mwApiKey = local?.merriamWebsterApiKey;
    return { apiKey, mwApiKey };
  };

  const existingCatsForCurrentTerm = (() => {
    const k = term.trim().toLowerCase();
    if (!k || !existingTermMap.has(k)) return [];
    return Array.from(existingTermMap.get(k)!);
  })();

  const handleSingleLookup = async (useQuoteContext = false) => {
    const cleanTerm = term.trim();
    if (!cleanTerm || isLookingUp) {
      if (!cleanTerm) setErrorMsg(t('add.need_term'));
      return;
    }
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setIsLookingUp(true);
    setErrorMsg(null);
    setSavedBanner(null);
    setConfirmDiscard(false);

    try {
      const { apiKey, mwApiKey } = getApiHeaders();

      if (useQuoteContext && quote.trim()) {
        // Reuse existing contextual endpoint /api/ai/article-lookup (zero backend prompt change!)
        const res = await fetchWithTimeout('/api/ai/article-lookup', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(apiKey ? { 'x-gemini-api-key': apiKey } : {}),
            ...(mwApiKey ? { 'x-mw-api-key': mwApiKey } : {})
          },
          body: JSON.stringify({ word: cleanTerm, sentence: quote.trim(), apiKey, mwApiKey }),
          timeoutMs: 30000,
          externalSignal: ctrl.signal
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || t('error.unknown'));
        if (data.phonetic) setPhonetic(String(data.phonetic).trim());
        setSourceMeta({
          source: data.source,
          sourceLabel: data.sourceLabel,
          dictionaryEdition: data.dictionaryEdition,
          translationProvider: data.translationProvider,
          mwFallbackReason: data.mwFallbackReason
        });
        setSenses([
          {
            checked: true,
            pos: normalizePos(data.pos) || 'n.',
            def: (data.def || '').trim(),
            defEn: data.defEn ? String(data.defEn).trim() : '',
            ex: quote.trim() || (data.ex ? String(data.ex).trim() : '')
          }
        ]);
      } else {
        const res = await fetchWithTimeout('/api/ai/word-all-meanings', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(apiKey ? { 'x-gemini-api-key': apiKey } : {}),
            ...(mwApiKey ? { 'x-mw-api-key': mwApiKey } : {})
          },
          body: JSON.stringify({ term: cleanTerm, apiKey, mwApiKey }),
          timeoutMs: 35000,
          externalSignal: ctrl.signal
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || t('error.unknown'));
        if (data.phonetic) setPhonetic(String(data.phonetic).trim());
        setSourceMeta({
          source: data.source,
          sourceLabel: data.sourceLabel,
          dictionaryEdition: data.dictionaryEdition,
          translationProvider: data.translationProvider,
          mwFallbackReason: data.mwFallbackReason,
          inflectedBase: data.inflectedBase
        });

        const list: SenseDraft[] = Array.isArray(data.meanings)
          ? data.meanings
              .map((m: any, idx: number) => ({
                checked: idx === 0,
                pos: normalizePos(m.pos) || 'n.',
                def: (m.def || '').trim(),
                defEn: m.defEn ? String(m.defEn).trim() : '',
                ex: quote.trim() || (m.ex ? String(m.ex).trim() : '')
              }))
              .filter((m: SenseDraft) => m.def || m.defEn)
          : [];
        if (list.length === 0) {
          setErrorMsg(t('add.batch_not_found'));
          setSenses([{ checked: true, pos: 'n.', def: '', defEn: '', ex: quote.trim() }]);
        } else {
          setSenses(list);
        }
      }
    } catch (err: any) {
      if (!isAbortError(err)) {
        setErrorMsg(err?.message || t('error.unknown'));
      }
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleSaveSingle = (keepOpen: boolean) => {
    const cleanTerm = term.trim();
    if (!cleanTerm) {
      setErrorMsg(t('add.need_term'));
      return;
    }
    const chosen = senses.filter((s) => s.checked && (s.def.trim() || s.defEn?.trim()));
    if (chosen.length === 0) {
      setErrorMsg(t('add.need_def'));
      return;
    }
    const catToSave = selectedCategory && selectedCategory !== '未分類' ? selectedCategory.trim() : undefined;
    saveLastCategory(selectedCategory, effectiveUid);

    onAddWords(
      chosen.map((s) => ({
        term: cleanTerm,
        pos: s.pos,
        def: s.def.trim() || s.defEn?.trim() || '',
        defEn: s.defEn?.trim() || undefined,
        ex: s.ex.trim() || quote.trim() || undefined,
        phonetic: phonetic.trim() || undefined,
        category: catToSave
      }))
    );

    if (keepOpen) {
      const catLabel = selectedCategory === '未分類' ? t('cat.uncategorized_short') : selectedCategory;
      setSavedBanner(t('add.saved_next', { term: cleanTerm, cat: catLabel }));
      setTerm('');
      setQuote('');
      setPhonetic('');
      setSenses([]);
      setSourceMeta(null);
      setErrorMsg(null);
      window.setTimeout(() => termInputRef.current?.focus(), 20);
    } else {
      onClose();
    }
  };

  const handleBatchLookup = async () => {
    const parsed = parseTvDraftLines(batchText);
    if (parsed.length === 0) {
      setBatchError(t('add.batch_empty_error'));
      return;
    }
    const capped = parsed.slice(0, 30);
    setBatchError(parsed.length > 30 ? t('add.batch_limit_note') : null);
    setIsBatchLoading(true);
    setBatchProgress({ done: 0, total: capped.length });

    const { apiKey, mwApiKey } = getApiHeaders();
    const results: BatchItem[] = new Array(capped.length);

    // Concurrency = 3 gentle batch lookup
    let cursor = 0;
    let doneCount = 0;

    const worker = async () => {
      while (cursor < capped.length) {
        const idx = cursor++;
        const item = capped[idx];
        const lower = item.term.toLowerCase();
        const existingCats = existingTermMap.has(lower) ? Array.from(existingTermMap.get(lower)!) : [];
        try {
          const res = await fetchWithTimeout('/api/ai/word-all-meanings', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(apiKey ? { 'x-gemini-api-key': apiKey } : {}),
              ...(mwApiKey ? { 'x-mw-api-key': mwApiKey } : {})
            },
            body: JSON.stringify({ term: item.term, apiKey, mwApiKey }),
            timeoutMs: 25000
          });
          const data = await res.json().catch(() => ({}));
          const rawMeanings = Array.isArray(data?.meanings)
            ? data.meanings
                .map((m: any) => ({
                  pos: normalizePos(m.pos) || 'n.',
                  def: (m.def || '').trim(),
                  defEn: m.defEn ? String(m.defEn).trim() : undefined,
                  ex: item.note || (m.ex ? String(m.ex).trim() : undefined)
                }))
                .filter((m: any) => m.def || m.defEn)
            : [];
          if (rawMeanings.length > 0) {
            results[idx] = {
              term: item.term,
              note: item.note,
              senses: rawMeanings,
              selectedSenseIdx: 0,
              customDef: rawMeanings[0].def || rawMeanings[0].defEn || '',
              customPos: rawMeanings[0].pos,
              checked: existingCats.length === 0,
              existingCats
            };
          } else {
            results[idx] = {
              term: item.term,
              note: item.note,
              senses: [],
              selectedSenseIdx: 0,
              customDef: '',
              customPos: 'n.',
              checked: false,
              existingCats,
              notFound: true
            };
          }
        } catch {
          results[idx] = {
            term: item.term,
            note: item.note,
            senses: [],
            selectedSenseIdx: 0,
            customDef: '',
            customPos: 'n.',
            checked: false,
            existingCats,
            notFound: true
          };
        } finally {
          doneCount++;
          setBatchProgress({ done: doneCount, total: capped.length });
        }
      }
    };

    await Promise.all([worker(), worker(), worker()]);
    setBatchItems(results);
    setIsBatchLoading(false);
  };

  const handleImportBatch = () => {
    if (!batchItems) return;
    const chosen = batchItems.filter((it) => it.checked && it.customDef.trim());
    if (chosen.length === 0) return;

    const catToSave = selectedCategory && selectedCategory !== '未分類' ? selectedCategory.trim() : undefined;
    saveLastCategory(selectedCategory, effectiveUid);

    onAddWords(
      chosen.map((it) => {
        const picked = it.senses[it.selectedSenseIdx];
        return {
          term: it.term,
          pos: it.customPos,
          def: it.customDef.trim(),
          defEn: picked?.defEn,
          ex: it.note || picked?.ex || undefined,
          category: catToSave
        };
      })
    );

    // Clear saved draft after importing
    setBatchText('');
    saveBatchDraft('', effectiveUid);
    setBatchItems(null);
    onClose();
  };

  const selectedBatchCount = batchItems ? batchItems.filter((i) => i.checked && i.customDef.trim()).length : 0;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-black/45 animate-enter"
      onClick={requestClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={t('add.title')}
        onClick={(e) => e.stopPropagation()}
        className="relative vm-modal-surface max-w-2xl w-full max-h-[92dvh] flex flex-col rounded-b-none rounded-t-2xl sm:rounded-xl pb-safe sm:pb-0 focus:outline-none"
      >
        <WashiTape
          variant={dailyDecor.washiVariant}
          className={`absolute -top-2.5 left-1/2 -translate-x-1/2 w-20 sm:w-24 h-5 ${dailyDecor.washiRotateClass} z-20`}
        />
        {/* Header */}
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3 px-5 pt-4 sm:pt-3.5 pb-3.5 border-b border-border-subtle shrink-0">
          <div className="flex items-center gap-1.5 min-w-0 shrink-0">
            <h2 className="relative inline-block font-serif text-xl font-medium text-ink pb-0.5 shrink-0">
              <span>{t('add.title')}</span>
              <BrushUnderline className="absolute left-0 -bottom-0.5 w-full h-2.5" />
            </h2>
            <BotanicalSprig
              variant="small"
              className="w-7 h-5 sm:w-8 sm:h-6 -mt-0.5 shrink-0 opacity-90"
            />
          </div>

          <div className="order-3 sm:order-2 w-full sm:w-auto sm:mr-auto sm:ml-2 inline-flex p-0.5 rounded-lg bg-surface-subtle border border-border-subtle">
            <button
              type="button"
              onClick={() => setTab('single')}
              className={`flex-1 sm:flex-initial px-2.5 min-h-[34px] sm:min-h-[28px] rounded-[6px] text-xs font-medium whitespace-nowrap transition cursor-pointer ${
                tab === 'single' ? 'bg-surface text-ink border border-border-subtle shadow-xs' : 'text-ink-muted hover:text-ink border border-transparent'
              }`}
            >
              {t('add.tab_single')}
            </button>
            <button
              type="button"
              onClick={() => setTab('batch')}
              className={`flex-1 sm:flex-initial px-2.5 min-h-[34px] sm:min-h-[28px] rounded-[6px] text-xs font-medium whitespace-nowrap transition cursor-pointer ${
                tab === 'batch' ? 'bg-surface text-ink border border-border-subtle shadow-xs' : 'text-ink-muted hover:text-ink border border-transparent'
              }`}
            >
              {t('add.tab_batch')}
            </button>
          </div>

          <button
            type="button"
            onClick={requestClose}
            aria-label={t('common.close')}
            className="order-2 sm:order-3 vm-btn-ghost min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] -mr-2 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Inline Dirty Close Confirmation Bar (#9) */}
        {confirmDiscard && (
          <div className="px-5 py-2.5 bg-warn-soft border-b border-[var(--vm-warn-border)] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0 animate-enter">
            <span className="font-medium text-warn">{t('add.discard_prompt')}</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="vm-btn-secondary min-h-[34px] sm:min-h-[28px] px-3 text-xs"
              >
                {t('add.discard_keep')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDiscard(false);
                  onClose();
                }}
                className="vm-btn-danger min-h-[34px] sm:min-h-[28px] px-3 text-xs"
              >
                {t('add.discard_confirm')}
              </button>
            </div>
          </div>
        )}

        {/* Sticky Category Bar (remembers last category per user!) */}
        <div className="px-5 py-2.5 bg-surface-subtle/60 border-b border-border-subtle flex items-center justify-between gap-2 shrink-0">
          <span className="text-xs font-medium text-ink-secondary">{t('add.category_label')}</span>
          <CategoryCombobox
            value={selectedCategory}
            onChange={handleCategoryChange}
            categories={categories}
            metas={metas}
            onCreateCategory={onAddCategory}
            align="right"
          />
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto vm-scrollbar px-5 py-4 space-y-4 min-h-0">
          {tab === 'single' ? (
            <>
              {savedBanner && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-success-soft text-success text-xs font-medium animate-enter">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>{savedBanner}</span>
                </div>
              )}

              {/* Word Input */}
              <div className="space-y-2">
                <div className="flex gap-2">
                  <input
                    ref={termInputRef}
                    type="text"
                    value={term}
                    onChange={(e) => {
                      // Do NOT wipe existing definitions on minor text edits!
                      setTerm(e.target.value);
                      if (savedBanner) setSavedBanner(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        handleSingleLookup(false);
                      }
                    }}
                    placeholder={t('add.term_placeholder')}
                    className="vm-input flex-1 px-3.5 min-h-[46px] sm:min-h-[42px] text-base font-medium min-w-0"
                  />
                  <button
                    type="button"
                    disabled={isLookingUp || !term.trim()}
                    onClick={() => handleSingleLookup(false)}
                    className="vm-btn-primary min-h-[46px] sm:min-h-[42px] px-4 text-sm shrink-0"
                  >
                    {isLookingUp ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Search className="w-4 h-4" />
                    )}
                    <span className="hidden sm:inline">{isLookingUp ? t('add.looking_up') : t('add.lookup_btn')}</span>
                  </button>
                </div>

                {existingCatsForCurrentTerm.length > 0 && (
                  <p className="text-xs text-warn bg-warn-soft px-3 py-1.5 rounded-lg">
                    {t('add.duplicate_warning', {
                      cats: existingCatsForCurrentTerm.map((c) => (c === '未分類' ? t('cat.uncategorized_short') : c)).join(', ')
                    })}
                  </p>
                )}

                {/* Collapsible TV Quote / Context Line */}
                <div>
                  {!showQuote && !quote ? (
                    <button
                      type="button"
                      onClick={() => setShowQuote(true)}
                      className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink transition cursor-pointer py-1"
                    >
                      <Quote className="w-3.5 h-3.5" />
                      <span>{t('add.quote_label')}</span>
                    </button>
                  ) : (
                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <AutoResizeTextarea
                        value={quote}
                        onChange={(e) => setQuote(e.target.value)}
                        placeholder={t('add.quote_placeholder')}
                        className="flex-1 px-3 py-2 min-h-[40px] sm:min-h-[34px] text-base sm:text-xs min-w-0"
                      />
                      <button
                        type="button"
                        disabled={isLookingUp || !term.trim() || !quote.trim()}
                        onClick={() => handleSingleLookup(true)}
                        className="vm-btn-secondary min-h-[40px] sm:min-h-[34px] px-3 text-xs shrink-0 self-start sm:self-auto"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{t('add.quote_lookup')}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {isLookingUp && (
                <AILoadingStatus
                  label={t('add.looking_up')}
                  onCancel={() => {
                    abortRef.current?.abort();
                    setIsLookingUp(false);
                  }}
                  compact
                />
              )}

              {errorMsg && (
                <div className="flex items-start gap-2 p-3 rounded-lg bg-danger-soft text-danger text-xs break-words">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Unified Single Lookup Result + Editable Senses (no duplicate preview!) */}
              {(senses.length > 0 || sourceMeta || phonetic) && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-semibold text-ink-secondary">{t('add.senses_label')}</span>
                      {phonetic && (
                        <span className="text-xs font-mono text-ink-muted">{phonetic}</span>
                      )}
                    </div>
                    {sourceMeta && <DictSourceBadge meta={sourceMeta} lang={lang} />}
                  </div>

                  <div className="space-y-2">
                    {senses.map((s, idx) => (
                      <div
                        key={idx}
                        className={`p-3 rounded-xl border transition space-y-2 ${
                          s.checked
                            ? 'bg-surface border-accent/60'
                            : 'bg-surface-subtle/50 border-border-subtle opacity-80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={s.checked}
                              onChange={(e) =>
                                setSenses((prev) =>
                                  prev.map((it, i) => (i === idx ? { ...it, checked: e.target.checked } : it))
                                )
                              }
                              className="w-4 h-4 accent-[var(--vm-accent)] cursor-pointer shrink-0"
                            />
                            <select
                              value={s.pos}
                              onChange={(e) =>
                                setSenses((prev) =>
                                  prev.map((it, i) => (i === idx ? { ...it, pos: e.target.value as POS } : it))
                                )
                              }
                              className="vm-input px-2 min-h-[36px] sm:min-h-[28px] text-xs font-medium cursor-pointer"
                            >
                              {POS_OPTIONS.map((p) => (
                                <option key={p} value={p}>{p}</option>
                              ))}
                            </select>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSenses((prev) => prev.filter((_, i) => i !== idx))}
                            aria-label={t('common.delete')}
                            className="vm-btn-ghost hover:text-danger min-w-[36px] min-h-[36px] sm:min-w-[28px] sm:min-h-[28px] shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="space-y-1.5 sm:pl-6">
                          <AutoResizeTextarea
                            value={s.def}
                            onChange={(e) =>
                              setSenses((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, def: e.target.value, checked: true } : it))
                              )
                            }
                            placeholder={t('add.def_zh_label')}
                            className="w-full px-2.5 py-1.5 min-h-[38px] sm:min-h-[30px] text-base sm:text-xs"
                          />
                          {s.checked && (
                            <>
                              <AutoResizeTextarea
                                value={s.defEn || ''}
                                onChange={(e) =>
                                  setSenses((prev) =>
                                    prev.map((it, i) => (i === idx ? { ...it, defEn: e.target.value } : it))
                                  )
                                }
                                placeholder={t('add.def_en_label')}
                                className="w-full px-2.5 py-1.5 min-h-[38px] sm:min-h-[30px] text-base sm:text-xs"
                              />
                              <AutoResizeTextarea
                                value={s.ex}
                                onChange={(e) =>
                                  setSenses((prev) =>
                                    prev.map((it, i) => (i === idx ? { ...it, ex: e.target.value } : it))
                                  )
                                }
                                placeholder={t('add.ex_label')}
                                className="w-full px-2.5 py-1.5 min-h-[38px] sm:min-h-[30px] text-base sm:text-xs"
                              />
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() =>
                  setSenses((prev) => [
                    ...prev,
                    { checked: true, pos: 'n.', def: '', defEn: '', ex: quote.trim() }
                  ])
                }
                className="vm-btn-ghost text-xs px-2 min-h-[36px] text-ink-secondary"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('add.add_sense')}</span>
              </button>

              {senses.length === 0 && !isLookingUp && (
                <div className="flex items-center justify-between gap-2 px-1 pt-1 border-t border-dashed border-border-subtle/80">
                  <div className="flex items-center gap-1.5 min-w-0 text-ink-muted">
                    <span className="font-hand text-[17px] sm:text-[18px] leading-snug">
                      {t('add.single_note')}
                    </span>
                    <CurvedArrow className="w-6 h-3.5 shrink-0 opacity-70" />
                  </div>
                  <DailyMarginalia
                    id={dailyDecor.doodleId}
                    className="w-10 h-9 sm:w-11 sm:h-10 shrink-0 opacity-85"
                  />
                </div>
              )}
            </>
          ) : (
            /* ── Batch / TV Draft Tab ── */
            <>
              {!batchItems ? (
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs text-ink-secondary leading-relaxed">{t('add.batch_hint')}</p>
                    {batchText.trim() && (
                      <button
                        type="button"
                        onClick={() => setBatchText('')}
                        className="vm-btn-ghost text-xs px-2 min-h-[30px] shrink-0 text-ink-muted hover:text-danger"
                      >
                        {t('add.batch_clear_draft')}
                      </button>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <span className="font-hand text-[18px] text-ink-secondary leading-snug">
                      {t('add.batch_note')}
                    </span>
                    <DailyMarginalia
                      id={dailyDecor.doodleId}
                      className="w-9 h-8 shrink-0 opacity-85"
                    />
                  </div>

                  <div className="relative pt-1">
                    <WashiTape
                      variant={dailyDecor.altWashiVariant}
                      className={`absolute -top-1.5 right-4 w-14 h-3.5 ${dailyDecor.altWashiRotateClass} z-10`}
                    />
                    <textarea
                      rows={8}
                      value={batchText}
                      onChange={(e) => setBatchText(e.target.value)}
                      placeholder={t('add.batch_placeholder')}
                      className="vm-input w-full p-3.5 text-sm font-mono leading-relaxed resize-y"
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-xs text-ink-muted inline-flex items-center gap-1">
                      <BookOpen className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {parsedDraftCount === 0
                          ? t('add.batch_parse_empty_hint')
                          : t('add.batch_draft_saved')}
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={isBatchLoading || parsedDraftCount === 0}
                      onClick={handleBatchLookup}
                      className="vm-btn-primary min-h-[44px] sm:min-h-[36px] px-4 text-xs shrink-0"
                    >
                      {isBatchLoading ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>{t('add.batch_parsing', batchProgress)}</span>
                        </>
                      ) : (
                        <>
                          <Search className="w-3.5 h-3.5" />
                          <span>
                            {parsedDraftCount > 0
                              ? t('add.batch_parse_count', { count: parsedDraftCount })
                              : t('add.batch_parse')}
                          </span>
                        </>
                      )}
                    </button>
                  </div>

                  {batchError && (
                    <div className="p-2.5 rounded-lg bg-warn-soft text-warn text-xs">{batchError}</div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink">
                      {t('add.batch_preview_title', {
                        selected: selectedBatchCount,
                        total: batchItems.length
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() => setBatchItems(null)}
                      className="vm-btn-ghost text-xs px-2 min-h-[32px]"
                    >
                      {t('add.batch_back_edit')}
                    </button>
                  </div>

                  {batchError && (
                    <div className="p-2.5 rounded-lg bg-warn-soft text-warn text-xs">{batchError}</div>
                  )}

                  <div className="space-y-2">
                    {batchItems.map((it, idx) => (
                      <div
                        key={it.term + idx}
                        className={`p-3 rounded-xl border space-y-2 ${
                          it.checked ? 'bg-surface border-accent/50' : 'bg-surface-subtle/50 border-border-subtle opacity-80'
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="checkbox"
                            checked={it.checked}
                            onChange={(e) =>
                              setBatchItems((prev) =>
                                prev ? prev.map((x, i) => (i === idx ? { ...x, checked: e.target.checked } : x)) : prev
                              )
                            }
                            className="w-4 h-4 accent-[var(--vm-accent)] cursor-pointer shrink-0"
                          />
                          <span className="text-sm font-semibold text-ink">{it.term}</span>
                          {it.existingCats.length > 0 && (
                            <Badge tone="warn">
                              {t('add.batch_exists', {
                                cat: it.existingCats.map((c) => (c === '未分類' ? t('cat.uncategorized_short') : c)).join(', ')
                              })}
                            </Badge>
                          )}
                          {it.senses.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setBatchItems((prev) =>
                                  prev
                                    ? prev.map((x, i) => {
                                        if (i !== idx) return x;
                                        const nextIdx = (x.selectedSenseIdx + 1) % x.senses.length;
                                        const nextSense = x.senses[nextIdx];
                                        return {
                                          ...x,
                                          selectedSenseIdx: nextIdx,
                                          customDef: nextSense.def || nextSense.defEn || '',
                                          customPos: nextSense.pos,
                                          checked: true
                                        };
                                      })
                                    : prev
                                )
                              }
                              className="vm-btn-secondary ml-auto min-h-[30px] sm:min-h-[26px] px-2 text-[11px]"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>
                                {t('add.batch_switch_sense')} {it.selectedSenseIdx + 1}/{it.senses.length}
                              </span>
                            </button>
                          )}
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2 sm:pl-6">
                          <select
                            value={it.customPos}
                            onChange={(e) =>
                              setBatchItems((prev) =>
                                prev ? prev.map((x, i) => (i === idx ? { ...x, customPos: e.target.value as POS } : x)) : prev
                              )
                            }
                            className="vm-input px-2 min-h-[36px] sm:min-h-[30px] text-xs cursor-pointer self-start"
                          >
                            {POS_OPTIONS.map((p) => (
                              <option key={p} value={p}>{p}</option>
                            ))}
                          </select>
                          <AutoResizeTextarea
                            value={it.customDef}
                            onChange={(e) =>
                              setBatchItems((prev) =>
                                prev
                                  ? prev.map((x, i) =>
                                      i === idx ? { ...x, customDef: e.target.value, checked: Boolean(e.target.value.trim()) } : x
                                    )
                                  : prev
                              )
                            }
                            placeholder={it.notFound ? t('add.batch_not_found') : t('add.def_zh_label')}
                            className="flex-1 px-2.5 py-1.5 min-h-[38px] sm:min-h-[30px] text-base sm:text-xs min-w-0"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer — 100% opaque surface so MobileNav never bleeds through (新C) */}
        <div className="px-5 py-3.5 border-t border-border-subtle bg-surface-subtle sm:rounded-b-xl flex flex-wrap items-center justify-end gap-2 shrink-0">
          {tab === 'single' ? (
            <>
              {!canSaveSingle && (
                <span className="w-full sm:w-auto sm:flex-1 min-w-0 text-xs text-ink-muted">
                  {t('add.save_disabled_hint')}
                </span>
              )}
              <button
                type="button"
                disabled={!canSaveSingle}
                onClick={() => handleSaveSingle(false)}
                className="vm-btn-secondary min-h-[44px] sm:min-h-[36px] px-4 text-xs sm:text-sm"
              >
                {t('add.save_close')}
              </button>
              <button
                type="button"
                disabled={!canSaveSingle}
                onClick={() => handleSaveSingle(true)}
                className="vm-btn-primary min-h-[44px] sm:min-h-[36px] px-5 text-xs sm:text-sm"
              >
                {t('add.save_continue')}
              </button>
            </>
          ) : batchItems ? (
            <button
              type="button"
              disabled={selectedBatchCount === 0}
              onClick={handleImportBatch}
              className="vm-btn-primary min-h-[44px] sm:min-h-[36px] px-5 text-sm"
            >
              {t('add.batch_import_selected', { count: selectedBatchCount })}
            </button>
          ) : (
            <button
              type="button"
              onClick={requestClose}
              className="vm-btn-secondary min-h-[44px] sm:min-h-[36px] px-4 text-sm"
            >
              {t('common.close')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
