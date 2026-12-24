import React from 'react';
import { BookOpen, Sparkles, Languages } from 'lucide-react';

export interface DictSourceMeta {
  source?: string;
  sourceLabel?: string;
  dictionaryEdition?: 'learners' | 'collegiate' | 'google' | 'cambridge' | 'ai' | string;
  translationProvider?: 'ai' | 'mt' | 'native' | string;
  mwFallbackReason?: string;
  inflectedBase?: string;
}

export function formatDictSourceText(meta: DictSourceMeta, lang: 'zh' | 'en'): {
  enLabel: string;
  zhLabel: string;
  combined: string;
  tone: 'mw' | 'dict' | 'ai';
} {
  const edition = meta.dictionaryEdition || (meta.source === 'merriam-webster' ? 'learners' : undefined);
  const rawLabel = (meta.sourceLabel || '').toLowerCase();

  let isMw = edition === 'learners' || edition === 'collegiate' || rawLabel.includes('韋氏') || rawLabel.includes('merriam');
  let isGoogle = edition === 'google' || meta.source === 'dictionary' || rawLabel.includes('google') || rawLabel.includes('雙語辭典');
  let isCambridge = edition === 'cambridge' || rawLabel.includes('劍橋') || rawLabel.includes('cambridge');

  const isAiZh = meta.translationProvider === 'ai' || rawLabel.includes('ai 翻譯') || rawLabel.includes('ai 輔助');
  const isMtZh = meta.translationProvider === 'mt' || rawLabel.includes('自動翻譯') || rawLabel.includes('機器翻譯');

  let enLabel = '';
  let zhLabel = '';
  let tone: 'mw' | 'dict' | 'ai' = 'ai';

  if (isMw) {
    tone = 'mw';
    const isCollegiate = edition === 'collegiate' || rawLabel.includes('collegiate');
    enLabel = lang === 'en'
      ? (isCollegiate ? "EN: Merriam-Webster Collegiate" : "EN: Merriam-Webster Learner's")
      : (isCollegiate ? '英英：韋氏大學辭典 (Collegiate)' : "英英：韋氏學習者辭典 (Learner's)");
    if (isAiZh) {
      zhLabel = lang === 'en' ? 'ZH: AI-translated' : '繁中：AI 輔助翻譯';
    } else if (isMtZh) {
      zhLabel = lang === 'en' ? 'ZH: Machine-translated' : '繁中：自動翻譯';
    } else {
      zhLabel = lang === 'en' ? 'ZH: Translated' : '繁中：輔助翻譯';
    }
  } else if (isCambridge) {
    tone = 'dict';
    enLabel = lang === 'en' ? 'EN: Cambridge Dictionary' : '英英：劍橋辭典';
    zhLabel = isAiZh
      ? (lang === 'en' ? 'ZH: AI-translated' : '繁中：AI 輔助翻譯')
      : (lang === 'en' ? 'ZH: Reference' : '繁中：雙語參考');
  } else if (isGoogle) {
    tone = 'dict';
    enLabel = lang === 'en' ? 'EN: Dictionary fallback' : '英英：雙語辭典備援';
    zhLabel = isMtZh
      ? (lang === 'en' ? 'ZH: Machine-translated' : '繁中：自動翻譯')
      : (lang === 'en' ? 'ZH: Dictionary / AI' : '繁中：輔助翻譯');
  } else {
    tone = 'ai';
    enLabel = lang === 'en' ? 'AI-generated definition' : 'AI 語境解析';
    zhLabel = meta.inflectedBase
      ? (lang === 'en' ? `Base: ${meta.inflectedBase}` : `原形：${meta.inflectedBase}`)
      : '';
  }

  return {
    enLabel,
    zhLabel,
    combined: [enLabel, zhLabel].filter(Boolean).join(' · '),
    tone
  };
}

export interface DictSourceBadgeProps {
  meta: DictSourceMeta;
  lang: 'zh' | 'en';
  className?: string;
}

export const DictSourceBadge: React.FC<DictSourceBadgeProps> = ({ meta, lang, className = '' }) => {
  const { enLabel, zhLabel, tone } = formatDictSourceText(meta, lang);
  const badgeStyle =
    tone === 'mw'
      ? 'bg-success-soft text-success'
      : tone === 'dict'
      ? 'bg-accent-soft text-accent-text'
      : 'bg-info-soft text-info';

  return (
    <div className={`inline-flex flex-wrap items-center gap-1.5 text-[11px] font-medium ${className}`.trim()}>
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] ${badgeStyle}`}>
        {tone === 'ai' ? <Sparkles className="w-3 h-3 shrink-0" /> : <BookOpen className="w-3 h-3 shrink-0" />}
        <span>{enLabel}</span>
      </span>
      {zhLabel && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-surface-subtle text-ink-secondary border border-border-subtle">
          <Languages className="w-3 h-3 shrink-0" />
          <span>{zhLabel}</span>
        </span>
      )}
    </div>
  );
};
