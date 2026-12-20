import React, { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';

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
        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-indigo-50/90 dark:bg-indigo-950/50 border border-indigo-100 dark:border-indigo-900/60 text-xs text-indigo-700 dark:text-indigo-300 ${className}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          <span className="truncate font-medium">
            {label}（已等待 {elapsedSec}s）
          </span>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="shrink-0 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 dark:hover:bg-rose-950/40 dark:hover:text-rose-300 transition-colors cursor-pointer"
          >
            取消
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className={`p-3.5 rounded-2xl bg-indigo-50/90 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${className}`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <Loader2 className="w-4 h-4 animate-spin text-indigo-600 dark:text-indigo-400 mt-0.5 shrink-0" />
        <div className="min-w-0">
          <div className="text-sm font-bold text-indigo-800 dark:text-indigo-200 flex flex-wrap items-center gap-2">
            <span>{label}</span>
            <span className="text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded-md bg-white/80 dark:bg-slate-900/70 text-indigo-600 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/70">
              已等待 {elapsedSec}s
            </span>
          </div>
          {showSlowHint && (
            <p className="text-xs text-indigo-600/90 dark:text-indigo-300/80 mt-0.5">
              模型處理時間較長，可繼續等待或點擊右側取消。
            </p>
          )}
        </div>
      </div>
      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          className="self-end sm:self-center shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-800 text-xs font-bold text-slate-600 dark:text-slate-200 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 dark:hover:bg-rose-950/40 dark:hover:text-rose-300 transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          取消
        </button>
      )}
    </div>
  );
};
