import React, { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { useI18n } from '../i18n';

interface AILoadingStatusProps {
  label: string;
  onCancel?: () => void;
  compact?: boolean;
  className?: string;
}

export const AILoadingStatus: React.FC<AILoadingStatusProps> = ({
  label,
  onCancel,
  compact = false,
  className = ''
}) => {
  const { t } = useI18n();
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    setElapsedSec(0);
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [label]);

  const showSlowHint = elapsedSec >= 10;

  if (compact) {
    return (
      <div
        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-surface-subtle border border-border-subtle text-xs text-ink-secondary ${className}`.trim()}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-accent-text shrink-0" />
          <span className="truncate font-medium">
            {label} · {t('common.wait_seconds', { sec: elapsedSec })}
          </span>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="vm-btn-secondary shrink-0 min-h-[36px] sm:min-h-[28px] px-2.5 text-xs"
          >
            {t('common.cancel')}
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className={`p-3.5 rounded-xl bg-surface-subtle border border-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${className}`.trim()}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <Loader2 className="w-4 h-4 animate-spin text-accent-text mt-0.5 shrink-0" />
        <div className="min-w-0">
          <div className="text-sm font-medium text-ink flex flex-wrap items-center gap-2">
            <span>{label}</span>
            <span className="text-xs font-mono tabular-nums px-1.5 py-0.5 rounded bg-surface border border-border-subtle text-ink-muted">
              {t('common.wait_seconds', { sec: elapsedSec })}
            </span>
          </div>
          {showSlowHint && (
            <p className="text-xs text-ink-muted mt-0.5">{t('common.ai_slow_hint')}</p>
          )}
        </div>
      </div>
      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          className="vm-btn-secondary self-end sm:self-center shrink-0 min-h-[44px] sm:min-h-[34px] px-3 text-xs"
        >
          <X className="w-3.5 h-3.5" />
          <span>{t('common.cancel')}</span>
        </button>
      )}
    </div>
  );
};
