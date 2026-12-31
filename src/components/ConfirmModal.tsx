import React, { useRef } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useDialogA11y } from '../utils/useDialogA11y';
import { useI18n } from '../i18n';

export interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  type?: 'danger' | 'warning' | 'info' | 'success';
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  title,
  message,
  type = 'warning',
  confirmText,
  cancelText,
  onConfirm,
  onCancel
}) => {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogA11y(isOpen, onCancel, dialogRef);

  if (!isOpen) return null;

  const icon = (() => {
    switch (type) {
      case 'danger':
        return (
          <div className="w-10 h-10 rounded-lg bg-danger-soft text-danger flex items-center justify-center shrink-0">
            <AlertCircle className="w-5 h-5" />
          </div>
        );
      case 'warning':
        return (
          <div className="w-10 h-10 rounded-lg bg-warn-soft text-warn flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
        );
      case 'success':
        return (
          <div className="w-10 h-10 rounded-lg bg-success-soft text-success flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        );
      default:
        return (
          <div className="w-10 h-10 rounded-lg bg-accent-soft text-accent-text flex items-center justify-center shrink-0">
            <Info className="w-5 h-5" />
          </div>
        );
    }
  })();

  const confirmBtnClass =
    type === 'danger'
      ? 'bg-danger hover:bg-danger-hover text-danger-contrast font-semibold rounded-[10px] min-h-[44px] sm:min-h-[36px] px-4 text-sm transition cursor-pointer'
      : type === 'warning'
      ? 'bg-warn hover:opacity-90 text-warn-contrast font-semibold rounded-[10px] min-h-[44px] sm:min-h-[36px] px-4 text-sm transition cursor-pointer'
      : type === 'success'
      ? 'bg-success-solid hover:opacity-90 text-success-contrast font-semibold rounded-[10px] min-h-[44px] sm:min-h-[36px] px-4 text-sm transition cursor-pointer'
      : 'vm-btn-primary min-h-[44px] sm:min-h-[36px] px-4 text-sm';

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 vm-backdrop animate-enter"
      onClick={onCancel}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="vm-modal-surface max-w-md w-full p-5 sm:p-6 focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3.5">
          {icon}
          <div className="flex-1 min-w-0">
            <h3 className="text-base font-semibold text-ink">{title}</h3>
            <p className="text-sm text-ink-secondary leading-relaxed whitespace-pre-line mt-1 break-words">
              {message}
            </p>
          </div>
          <button
            type="button"
            aria-label={t('common.close')}
            onClick={onCancel}
            className="vm-btn-ghost min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] -mr-2 -mt-2 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-2 mt-6">
          <button
            type="button"
            onClick={onCancel}
            className="vm-btn-secondary min-h-[44px] sm:min-h-[36px] px-4 text-sm"
          >
            {cancelText || t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={confirmBtnClass}
          >
            {confirmText || t('common.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
};
