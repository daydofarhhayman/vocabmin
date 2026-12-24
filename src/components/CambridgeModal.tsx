import React from 'react';
import { ExternalLink, Volume2 } from 'lucide-react';
import { tts } from '../services/tts';
import { useI18n } from '../i18n';
import { ModalShell } from './ui';

interface CambridgeModalProps {
  word: string;
  isOpen: boolean;
  onClose: () => void;
  lang?: 'en' | 'zh-tw';
}

export const CambridgeModal: React.FC<CambridgeModalProps> = ({
  word,
  isOpen,
  onClose,
  lang = 'en'
}) => {
  const { t } = useI18n();
  if (!isOpen || !word) return null;

  const normalizedWord = word.trim().toLowerCase();
  const zhTwUrl = `https://dictionary.cambridge.org/dictionary/english-chinese-traditional/${encodeURIComponent(normalizedWord)}`;
  const enUrl = `https://dictionary.cambridge.org/dictionary/english/${encodeURIComponent(normalizedWord)}`;
  const dictionaryUrl = lang === 'zh-tw' ? zhTwUrl : enUrl;
  const editionLabel = lang === 'zh-tw' ? t('dict.edition_zh') : t('dict.edition_en');

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('dict.cambridge_title')}
      closeLabel={t('common.close')}
      maxWidthClass="max-w-md"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="vm-btn-ghost min-h-[44px] sm:min-h-[36px] px-3 text-sm"
          >
            {t('common.back')}
          </button>
          <a
            href={lang === 'zh-tw' ? enUrl : zhTwUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="vm-btn-secondary min-h-[44px] sm:min-h-[36px] px-3 text-sm"
          >
            <span>{lang === 'zh-tw' ? t('dict.cambridge_alt_en') : t('dict.cambridge_alt_zh')}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <a
            href={dictionaryUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="vm-btn-primary min-h-[44px] sm:min-h-[36px] px-4 text-sm"
          >
            <span>{t('dict.cambridge_open', { edition: editionLabel })}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="p-4 rounded-xl bg-surface-subtle border border-border-subtle flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[11px] font-medium text-ink-muted uppercase tracking-wider">
              {t('dict.query_label')}
            </span>
            <h3 className="text-xl font-bold text-ink break-words mt-0.5">{word}</h3>
          </div>
          <button
            type="button"
            onClick={() => tts.speak(word)}
            aria-label={t('dict.speak_title')}
            className="vm-btn-secondary min-w-[44px] min-h-[44px] shrink-0"
          >
            <Volume2 className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-ink-secondary leading-relaxed">
          {t('dict.cambridge_desc', { edition: editionLabel })}
        </p>
      </div>
    </ModalShell>
  );
};
