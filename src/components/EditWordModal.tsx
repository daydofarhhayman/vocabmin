import React, { useState, useEffect, useMemo } from 'react';
import { Plus, Trash2, Sparkles, Loader2 } from 'lucide-react';
import { POS, Word } from '../types';
import { useI18n } from '../i18n';
import { normalizePos } from '../utils/pos';
import { storage } from '../services/storage';
import { buildCategoryMetas } from '../utils/categoryHelpers';
import { ModalShell, AutoResizeTextarea } from './ui';
import { CategoryCombobox } from './CategoryCombobox';

interface EditWordModalProps {
  isOpen: boolean;
  onClose: () => void;
  word: Word | null;
  allWords: Word[];
  onUpdateGroup: (oldTerm: string, newWords: Partial<Word>[]) => void;
  lang: 'zh' | 'en';
  categories?: string[];
  onAddCategory?: (categoryName: string) => void;
  apiKey?: string;
}

interface DefinitionRow {
  id?: string;
  pos: POS;
  def: string;
  defEn?: string;
  ex: string;
  level: number;
  interval?: number;
  easeFactor?: number;
  timestamp?: number;
  lastReview?: number;
  nextReview?: number;
}

const POS_OPTIONS: POS[] = ['n.', 'v.', 'adj.', 'adv.', 'phr.', 'other'];

export const EditWordModal: React.FC<EditWordModalProps> = ({
  isOpen,
  onClose,
  word,
  allWords,
  onUpdateGroup,
  categories = [],
  onAddCategory,
  apiKey: propApiKey
}) => {
  const { t } = useI18n();
  const [term, setTerm] = useState('');
  const [category, setCategory] = useState('未分類');
  const [definitions, setDefinitions] = useState<DefinitionRow[]>([]);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const { metas } = useMemo(() => buildCategoryMetas(categories, allWords), [categories, allWords]);

  useEffect(() => {
    if (!isOpen || !word) return;
    setTerm(word.term || '');
    const lower = (word.term || '').trim().toLowerCase();
    const entries = allWords.filter((w) => (w.term || '').trim().toLowerCase() === lower);
    const source = entries.length > 0 ? entries : [word];
    const detectedCat = source.find((e) => e.category && e.category !== '未分類')?.category || '未分類';
    setCategory(detectedCat);
    setDefinitions(
      source.map((e) => ({
        id: e.id,
        pos: normalizePos(e.pos) || 'n.',
        def: e.def || '',
        defEn: e.defEn || '',
        ex: e.ex || '',
        level: e.level ?? 0,
        interval: e.interval,
        easeFactor: e.easeFactor,
        timestamp: e.timestamp,
        lastReview: e.lastReview,
        nextReview: e.nextReview
      }))
    );
    setFeedback(null);
  }, [isOpen, word, allWords]);

  if (!isOpen || !word) return null;

  const handleAiPolish = async () => {
    const cleanTerm = term.trim();
    if (!cleanTerm || isAiLoading) return;
    const currentSettings = storage.getLocalSettings(storage.getCurrentUser()?.uid);
    const apiKey = propApiKey || currentSettings?.geminiApiKey;
    const mwApiKey = currentSettings?.merriamWebsterApiKey;

    setIsAiLoading(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/ai/article-lookup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { 'x-gemini-api-key': apiKey } : {}),
          ...(mwApiKey ? { 'x-mw-api-key': mwApiKey } : {})
        },
        body: JSON.stringify({
          word: cleanTerm,
          sentence: definitions[0]?.ex || '',
          apiKey,
          mwApiKey
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || t('error.unknown'));
      if (data && (data.def || data.defEn || data.ex)) {
        setDefinitions((prev) => {
          if (prev.length === 0) {
            return [{
              pos: normalizePos(data.pos) || 'n.',
              def: data.def || '',
              defEn: data.defEn || '',
              ex: data.ex || '',
              level: 0
            }];
          }
          const next = [...prev];
          next[0] = {
            ...next[0],
            pos: normalizePos(data.pos) || next[0].pos,
            def: data.def || next[0].def,
            defEn: data.defEn || next[0].defEn,
            ex: data.ex || next[0].ex
          };
          return next;
        });
      }
    } catch (err: any) {
      setFeedback(err?.message || t('error.unknown'));
    } finally {
      setIsAiLoading(false);
    }
  };

  const handleSave = () => {
    const cleanTerm = term.trim();
    if (!cleanTerm) {
      setFeedback(t('add.need_term'));
      return;
    }
    const validDefs = definitions.filter((d) => d.def.trim() || d.defEn?.trim());
    if (validDefs.length === 0) {
      setFeedback(t('add.need_def'));
      return;
    }
    const normCat = category && category !== '未分類' ? category.trim() : undefined;
    const payload: Partial<Word>[] = validDefs.map((d) => ({
      id: d.id,
      term: cleanTerm,
      pos: d.pos,
      def: d.def.trim() || d.defEn?.trim() || '',
      defEn: d.defEn?.trim() || undefined,
      ex: d.ex.trim() || undefined,
      category: normCat,
      level: d.level,
      interval: d.interval,
      easeFactor: d.easeFactor,
      timestamp: d.timestamp,
      lastReview: d.lastReview,
      nextReview: d.nextReview
    }));
    onUpdateGroup(word.term, payload);
    onClose();
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('edit.title')}
      closeLabel={t('common.close')}
      maxWidthClass="max-w-xl"
      mobileSheet
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="vm-btn-secondary min-h-[44px] sm:min-h-[36px] px-4 text-sm"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="vm-btn-primary min-h-[44px] sm:min-h-[36px] px-5 text-sm"
          >
            {t('edit.save_changes')}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-ink-secondary">{t('add.term_label')}</label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                className="vm-input flex-1 px-3 min-h-[44px] sm:min-h-[36px] text-sm font-medium min-w-0"
              />
              <button
                type="button"
                onClick={handleAiPolish}
                disabled={isAiLoading}
                className="vm-btn-secondary min-h-[44px] sm:min-h-[36px] px-2.5 text-xs shrink-0"
                title={t('edit.ai_polish')}
              >
                {isAiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{t('edit.ai_polish')}</span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-ink-secondary block">{t('add.category_label')}</label>
            <CategoryCombobox
              value={category}
              onChange={setCategory}
              categories={categories}
              metas={metas}
              onCreateCategory={onAddCategory}
              triggerClassName="w-full"
            />
          </div>
        </div>

        {feedback && (
          <div className="p-2.5 rounded-lg bg-danger-soft text-danger text-xs">{feedback}</div>
        )}

        <div className="space-y-3">
          {definitions.map((row, idx) => (
            <div key={row.id || idx} className="p-3.5 rounded-xl bg-surface-subtle border border-border-subtle space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <select
                  value={row.pos}
                  onChange={(e) =>
                    setDefinitions((prev) =>
                      prev.map((d, i) => (i === idx ? { ...d, pos: e.target.value as POS } : d))
                    )
                  }
                  className="vm-input px-2.5 min-h-[36px] sm:min-h-[30px] text-xs font-medium cursor-pointer"
                >
                  {POS_OPTIONS.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
                <div className="flex items-center gap-2">
                  <select
                    value={row.level}
                    onChange={(e) =>
                      setDefinitions((prev) =>
                        prev.map((d, i) => (i === idx ? { ...d, level: Number(e.target.value) } : d))
                      )
                    }
                    className="vm-input px-2 min-h-[36px] sm:min-h-[30px] text-xs cursor-pointer"
                  >
                    <option value={0}>{t('level.0')}</option>
                    <option value={1}>{t('level.1')}</option>
                    <option value={2}>{t('level.2')}</option>
                    <option value={3}>{t('level.3')}</option>
                  </select>
                  {definitions.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setDefinitions((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={t('detail.delete_sense')}
                      className="vm-btn-ghost hover:text-danger min-w-[36px] min-h-[36px] sm:min-w-[30px] sm:min-h-[30px]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <AutoResizeTextarea
                value={row.def}
                onChange={(e) =>
                  setDefinitions((prev) =>
                    prev.map((d, i) => (i === idx ? { ...d, def: e.target.value } : d))
                  )
                }
                placeholder={t('add.def_zh_label')}
                className="w-full px-3 py-2 min-h-[40px] sm:min-h-[34px] text-base sm:text-sm"
              />

              <AutoResizeTextarea
                value={row.defEn || ''}
                onChange={(e) =>
                  setDefinitions((prev) =>
                    prev.map((d, i) => (i === idx ? { ...d, defEn: e.target.value } : d))
                  )
                }
                placeholder={t('add.def_en_label')}
                className="w-full px-3 py-2 min-h-[40px] sm:min-h-[34px] text-base sm:text-xs"
              />

              <AutoResizeTextarea
                minRows={2}
                maxHeight={140}
                value={row.ex}
                onChange={(e) =>
                  setDefinitions((prev) =>
                    prev.map((d, i) => (i === idx ? { ...d, ex: e.target.value } : d))
                  )
                }
                placeholder={t('add.ex_label')}
                className="w-full px-3 py-2 text-base sm:text-xs"
              />
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() =>
            setDefinitions((prev) => [...prev, { pos: 'n.', def: '', defEn: '', ex: '', level: 0 }])
          }
          className="vm-btn-secondary w-full min-h-[44px] sm:min-h-[36px] text-xs"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{t('edit.add_def')}</span>
        </button>
      </div>
    </ModalShell>
  );
};
