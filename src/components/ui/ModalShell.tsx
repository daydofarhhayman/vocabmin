import React, { useRef } from 'react';
import { X } from 'lucide-react';
import { useDialogA11y } from '../../utils/useDialogA11y';

export interface ModalShellProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  closeLabel?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  zIndexClass?: string;
  mobileSheet?: boolean;
}

export const ModalShell: React.FC<ModalShellProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  closeLabel = 'Close',
  maxWidthClass = 'max-w-lg',
  children,
  footer,
  zIndexClass = 'z-[60]',
  mobileSheet = false
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogA11y(isOpen, onClose, dialogRef);

  if (!isOpen) return null;

  return (
    <div
      className={`fixed inset-0 ${zIndexClass} flex ${
        mobileSheet ? 'items-end sm:items-center' : 'items-center'
      } justify-center sm:p-4 ${mobileSheet ? 'p-0' : 'p-4'} vm-backdrop animate-enter`}
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={`vm-modal-surface ${maxWidthClass} w-full flex flex-col max-h-[90dvh] focus:outline-none ${
          mobileSheet ? 'rounded-b-none rounded-t-2xl sm:rounded-xl pb-safe sm:pb-0' : ''
        }`}
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-border-subtle shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-ink truncate">{title}</h2>
            {subtitle && <p className="text-xs text-ink-muted mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="vm-btn-ghost vm-hit-44 min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] -mr-2 -mt-1.5 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto vm-scrollbar px-5 py-4 min-h-0">
          {children}
        </div>

        {footer && (
          <div className="px-5 py-3.5 border-t border-border-subtle shrink-0 bg-surface-subtle rounded-b-xl">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
