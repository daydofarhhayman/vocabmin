import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Plus,
  Edit2,
  Trash2,
  Check,
  GitMerge,
  AlertCircle
} from 'lucide-react';
import { Word } from '../types';
import { useDialogA11y } from '../utils/useDialogA11y';
import { useI18n } from '../i18n';
import {
  buildCategoryMetas,
  getCategoryColor,
  isReservedCategoryName,
  MAX_CATEGORY_NAME_LEN,
  MAX_CUSTOM_CATEGORIES
} from '../utils/categoryHelpers';
import { ConfirmModal } from './ConfirmModal';

interface CategoryManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  categories: string[];
  words: Word[];
  onAddCategory: (categoryName: string) => void;
  onRenameCategory: (oldName: string, newName: string) => void;
  onDeleteCategory: (categoryName: string, opts?: { silent?: boolean }) => void;
  onMergeCategory?: (sourceCategory: string, targetCategory: string) => void | Promise<void>;
}

export const CategoryManagerModal: React.FC<CategoryManagerModalProps> = ({
  isOpen,
  onClose,
  categories,
  words,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onMergeCategory
}) => {
  const { t } = useI18n();
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [editInput, setEditInput] = useState('');
  const [mergingCategory, setMergingCategory] = useState<string | null>(null);
  const [mergeTarget, setMergeTarget] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ name: string; count: number } | null>(null);
  const [errorMessage, setErrorMessage] = useState('');

  const { metas, uncategorizedCount } = useMemo(
    () => buildCategoryMetas(categories, words),
    [categories, words]
  );

  useEffect(() => {
    if (!isOpen) {
      setEditingCategory(null);
      setMergingCategory(null);
      setDeleteTarget(null);
      setErrorMessage('');
    }
  }, [isOpen]);

  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogA11y(isOpen && !deleteTarget, onClose, dialogRef, {
    onEscape: () => {
      if (editingCategory) {
        setEditingCategory(null);
        dialogRef.current?.focus({ preventScroll: true });
      } else if (mergingCategory) {
        setMergingCategory(null);
        dialogRef.current?.focus({ preventScroll: true });
      } else {
        onClose();
      }
    }
  });

  if (!isOpen) return null;

  const isFull = metas.length >= MAX_CUSTOM_CATEGORIES;

  const handleCreate = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = newCategoryName.trim().slice(0, MAX_CATEGORY_NAME_LEN);
    if (!clean) return;
    if (isFull) {
      setErrorMessage(t('cat.quota_full'));
      return;
    }
    if (isReservedCategoryName(clean)) {
      setErrorMessage(t('cat.name_reserved'));
      return;
    }
    if (metas.some((m) => m.name.toLowerCase() === clean.toLowerCase())) {
      setErrorMessage(t('cat.name_exists'));
      return;
    }
    setErrorMessage('');
    onAddCategory(clean);
    setNewCategoryName('');
  };

  const handleSaveRename = (oldName: string) => {
    const clean = editInput.trim().slice(0, MAX_CATEGORY_NAME_LEN);
    if (!clean || clean === oldName) {
      setEditingCategory(null);
      return;
    }
    if (isReservedCategoryName(clean)) {
      setErrorMessage(t('cat.name_reserved'));
      return;
    }
    if (metas.some((m) => m.name !== oldName && m.name.toLowerCase() === clean.toLowerCase())) {
      setErrorMessage(t('cat.name_exists'));
      return;
    }
    setErrorMessage('');
    onRenameCategory(oldName, clean);
    setEditingCategory(null);
  };

  const handleConfirmMerge = async () => {
    if (!mergingCategory || !mergeTarget || !onMergeCategory) return;
    await Promise.resolve(onMergeCategory(mergingCategory, mergeTarget));
    setMergingCategory(null);
    setMergeTarget('');
  };

  return (
    <>
      <div
        className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 vm-backdrop animate-enter"
        onClick={onClose}
      >
        <div
          ref={dialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={t('cat.manage_title')}
          onClick={(e) => e.stopPropagation()}
          className="vm-modal-surface max-w-lg w-full max-h-[88dvh] flex flex-col rounded-b-none rounded-t-2xl sm:rounded-xl pb-safe sm:pb-0 focus:outline-none"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-border-subtle shrink-0">
            <div>
              <h2 className="text-base font-semibold text-ink">{t('cat.manage_title')}</h2>
              <p className="text-xs text-ink-muted mt-0.5 tabular-nums">
                {t('cat.quota_hint', { count: metas.length, max: MAX_CUSTOM_CATEGORIES })}
              </p>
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

          {/* Create Form */}
          <form onSubmit={handleCreate} className="px-5 pt-4 pb-3 border-b border-border-subtle space-y-2 shrink-0">
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={MAX_CATEGORY_NAME_LEN}
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder={t('cat.new_placeholder')}
                className="vm-input flex-1 px-3 min-h-[44px] sm:min-h-[36px] text-sm"
              />
              <button
                type="submit"
                disabled={!newCategoryName.trim() || isFull}
                className="vm-btn-primary min-h-[44px] sm:min-h-[36px] px-3.5 text-xs shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{t('common.create')}</span>
              </button>
            </div>
            <p className="text-xs text-ink-muted">{t('cat.tv_tip')}</p>
            {errorMessage && (
              <div className="flex items-center gap-1.5 text-xs text-danger bg-danger-soft px-3 py-2 rounded-lg">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}
          </form>

          {/* List */}
          <div className="flex-1 overflow-y-auto vm-scrollbar px-5 py-3 space-y-1.5">
            {/* Uncategorized inbox row */}
            <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-surface-subtle border border-border-subtle text-xs">
              <span className="inline-flex items-center gap-2 text-ink-secondary font-medium">
                <span className="w-2 h-2 rounded-full bg-border-strong" />
                <span>{t('cat.uncategorized')}</span>
              </span>
              <span className="text-ink-muted tabular-nums">{uncategorizedCount}</span>
            </div>

            {metas.length === 0 ? (
              <p className="text-xs text-ink-muted text-center py-8">{t('cat.no_categories')}</p>
            ) : (
              metas.map((meta) => {
                const color = getCategoryColor(meta.name);
                const isEditing = editingCategory === meta.name;
                const isMerging = mergingCategory === meta.name;
                const otherCats = metas.filter((m) => m.name !== meta.name);

                return (
                  <div
                    key={meta.name}
                    className="rounded-lg border border-border-subtle bg-surface px-3 py-2 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      {isEditing ? (
                        <div className="flex-1 flex items-center gap-1.5 min-w-0">
                          <input
                            type="text"
                            maxLength={MAX_CATEGORY_NAME_LEN}
                            autoFocus
                            value={editInput}
                            onChange={(e) => setEditInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveRename(meta.name);
                            }}
                            placeholder={t('cat.rename_placeholder')}
                            className="vm-input flex-1 px-2.5 min-h-[38px] sm:min-h-[30px] text-xs min-w-0"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveRename(meta.name)}
                            aria-label={t('common.save')}
                            className="vm-btn-primary min-w-[38px] min-h-[38px] sm:min-w-[30px] sm:min-h-[30px]"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCategory(null)}
                            aria-label={t('common.cancel')}
                            className="vm-btn-ghost min-w-[38px] min-h-[38px] sm:min-w-[30px] sm:min-h-[30px]"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: color.dot }}
                            />
                            <span className="text-sm font-medium text-ink truncate">{meta.name}</span>
                            <span className="text-xs text-ink-muted tabular-nums shrink-0">{meta.count}</span>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            {onMergeCategory && otherCats.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCategory(null);
                                  setMergingCategory(isMerging ? null : meta.name);
                                  setMergeTarget(otherCats[0]?.name || '');
                                }}
                                aria-label={t('common.merge')}
                                title={t('cat.merge_title')}
                                className="vm-btn-ghost min-w-[40px] min-h-[40px] sm:min-w-[30px] sm:min-h-[30px]"
                              >
                                <GitMerge className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setMergingCategory(null);
                                setEditingCategory(meta.name);
                                setEditInput(meta.name);
                                setErrorMessage('');
                              }}
                              aria-label={t('common.rename')}
                              title={t('common.rename')}
                              className="vm-btn-ghost min-w-[40px] min-h-[40px] sm:min-w-[30px] sm:min-h-[30px]"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ name: meta.name, count: meta.count })}
                              aria-label={t('common.delete')}
                              title={t('common.delete')}
                              className="vm-btn-ghost hover:text-danger min-w-[40px] min-h-[40px] sm:min-w-[30px] sm:min-h-[30px]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>

                    {isMerging && otherCats.length > 0 && (
                      <div className="pt-2 border-t border-border-subtle space-y-2 animate-enter">
                        <p className="text-xs text-ink-secondary">
                          {t('cat.merge_desc', { source: meta.name })}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={t('cat.merge_target')}
                            value={mergeTarget}
                            onChange={(e) => setMergeTarget(e.target.value)}
                            className="vm-input flex-1 min-w-[160px] px-2.5 min-h-[40px] sm:min-h-[32px] text-xs cursor-pointer"
                          >
                            {otherCats.map((o) => (
                              <option key={o.name} value={o.name}>
                                {o.name} ({o.count})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={handleConfirmMerge}
                            className="vm-btn-primary min-h-[40px] sm:min-h-[32px] px-3 text-xs"
                          >
                            {t('cat.merge_confirm')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title={t('cat.delete_title')}
        message={
          deleteTarget
            ? t('cat.delete_msg', { name: deleteTarget.name, count: deleteTarget.count })
            : ''
        }
        type="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) onDeleteCategory(deleteTarget.name);
          setDeleteTarget(null);
        }}
      />
    </>
  );
};
