import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Plus, Check, Search, X } from 'lucide-react';
import { useI18n } from '../i18n';
import {
  getCategoryColor,
  isReservedCategoryName,
  MAX_CATEGORY_NAME_LEN,
  MAX_CUSTOM_CATEGORIES,
  CategoryMeta
} from '../utils/categoryHelpers';

export interface CategoryComboboxProps {
  value: string;
  onChange: (category: string) => void;
  categories: string[];
  metas?: CategoryMeta[];
  onCreateCategory?: (name: string) => void;
  allowUncategorized?: boolean;
  compact?: boolean;
  triggerClassName?: string;
  placeholder?: string;
  ariaLabel?: string;
  align?: 'left' | 'right';
}

export const CategoryCombobox: React.FC<CategoryComboboxProps> = ({
  value,
  onChange,
  categories,
  metas,
  onCreateCategory,
  allowUncategorized = true,
  compact = false,
  triggerClassName = '',
  placeholder,
  ariaLabel,
  align = 'left'
}) => {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; flipUp: boolean; maxH: number } | null>(null);
  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.innerWidth < 640 : false));

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const normalizedValue = (value || '').trim() || '未分類';
  const displayValue =
    normalizedValue === '未分類' ? t('cat.uncategorized_short') : normalizedValue;
  const color = normalizedValue === '未分類' ? null : getCategoryColor(normalizedValue);

  const updatePosition = useCallback(() => {
    const mobile = window.innerWidth < 640;
    setIsMobile(mobile);
    if (mobile) {
      setPos(null);
      return;
    }
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popW = Math.min(264, window.innerWidth - 16);
    const spaceBelow = window.innerHeight - rect.bottom - 16;
    const spaceAbove = rect.top - 24;
    // Prefer opening downward; only flip up if below is very tight AND above has noticeably more room
    const flipUp = spaceBelow < 180 && spaceAbove > spaceBelow;
    const availableH = flipUp ? spaceAbove : spaceBelow;
    const maxH = Math.min(260, Math.max(120, availableH - 52));
    let left = align === 'right' ? rect.right - popW : rect.left;
    left = Math.max(8, Math.min(left, window.innerWidth - popW - 8));
    setPos({
      top: flipUp ? rect.top - 6 : rect.bottom + 6,
      left,
      width: popW,
      flipUp,
      maxH
    });
  }, [align]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setActiveIdx(0);
      setPos(null);
      return;
    }
    updatePosition();
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    const onScrollOrResize = () => updatePosition();
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc, true);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc, true);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open, updatePosition]);

  const countMap = useMemo(() => {
    const map = new Map<string, number>();
    metas?.forEach((m) => map.set(m.name, m.count));
    return map;
  }, [metas]);

  const orderedCategories = useMemo(() => {
    if (metas && metas.length > 0) {
      return metas.map((m) => m.name);
    }
    return categories.filter((c) => c && c.trim() && c.trim() !== '未分類');
  }, [categories, metas]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = allowUncategorized ? ['未分類', ...orderedCategories] : orderedCategories;
    if (!q) return list;
    return list.filter((c) => {
      const label = c === '未分類' ? t('cat.uncategorized_short') : c;
      return label.toLowerCase().includes(q) || c.toLowerCase().includes(q);
    });
  }, [orderedCategories, query, allowUncategorized, t]);

  const cleanQuery = query.trim().slice(0, MAX_CATEGORY_NAME_LEN);
  const existsExact = orderedCategories.some((c) => c.toLowerCase() === cleanQuery.toLowerCase());
  const isFull = orderedCategories.length >= MAX_CUSTOM_CATEGORIES;
  const canCreate =
    Boolean(onCreateCategory) &&
    cleanQuery.length > 0 &&
    !existsExact &&
    !isReservedCategoryName(cleanQuery) &&
    !isFull;

  const handleSelect = (cat: string) => {
    onChange(cat);
    setOpen(false);
  };

  const handleCreate = () => {
    if (!canCreate || !onCreateCategory) return;
    onCreateCategory(cleanQuery);
    onChange(cleanQuery);
    setOpen(false);
  };

  const totalOptions = filtered.length + (canCreate ? 1 : 0);

  const listBody = (
    <>
      <div className="p-2.5 sm:p-2 border-b border-border-subtle flex items-center gap-2 shrink-0">
        <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-ink-muted shrink-0" />
        <input
          ref={inputRef}
          type="text"
          maxLength={MAX_CATEGORY_NAME_LEN}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIdx(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActiveIdx((i) => Math.min(totalOptions - 1, i + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIdx((i) => Math.max(0, i - 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (activeIdx < filtered.length) {
                handleSelect(filtered[activeIdx]);
              } else if (canCreate) {
                handleCreate();
              }
            }
          }}
          placeholder={placeholder || t('cat.search_placeholder')}
          className="w-full bg-transparent text-base sm:text-xs text-ink placeholder:text-ink-muted focus:outline-none"
        />
      </div>

      <div
        className="overflow-y-auto vm-scrollbar p-1.5 sm:p-1 flex-1"
        style={!isMobile && pos ? { maxHeight: `${pos.maxH}px` } : undefined}
      >
        {filtered.map((cat, idx) => {
          const isUncat = cat === '未分類';
          const label = isUncat ? t('cat.uncategorized_short') : cat;
          const dotColor = isUncat ? null : getCategoryColor(cat).dot;
          const selected = normalizedValue === cat;
          const count = countMap.get(cat);
          return (
            <button
              key={cat}
              type="button"
              onClick={() => handleSelect(cat)}
              className={`w-full flex items-center justify-between gap-2 px-3 sm:px-2.5 min-h-[44px] sm:min-h-[32px] rounded-lg text-sm sm:text-xs text-left transition cursor-pointer ${
                idx === activeIdx || selected
                  ? 'bg-surface-hover text-ink'
                  : 'text-ink-secondary hover:bg-surface-hover/70'
              }`}
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                {dotColor ? (
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: dotColor }}
                  />
                ) : (
                  <span className="w-2 h-2 rounded-full bg-border-strong shrink-0" />
                )}
                <span className="truncate">{label}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 shrink-0">
                {count !== undefined && !isUncat && (
                  <span className="text-[11px] text-ink-muted tabular-nums">{count}</span>
                )}
                {selected && <Check className="w-3.5 h-3.5 text-accent-text" />}
              </span>
            </button>
          );
        })}

        {canCreate && (
          <button
            type="button"
            onClick={handleCreate}
            className={`w-full flex items-center gap-2 px-3 sm:px-2.5 min-h-[44px] sm:min-h-[32px] rounded-lg text-sm sm:text-xs font-medium text-accent-text transition cursor-pointer mt-0.5 ${
              activeIdx === filtered.length ? 'bg-accent-soft' : 'hover:bg-accent-soft/70'
            }`}
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t('cat.create_inline', { name: cleanQuery })}</span>
          </button>
        )}
      </div>

      {orderedCategories.length >= 40 && (
        <div className="px-3 py-1.5 border-t border-border-subtle text-[11px] text-warn bg-warn-soft/50 shrink-0">
          {isFull
            ? t('cat.quota_full')
            : t('cat.quota_hint', { count: orderedCategories.length, max: MAX_CUSTOM_CATEGORIES })}
        </div>
      )}
    </>
  );

  const popover =
    open && typeof document !== 'undefined'
      ? isMobile
        ? createPortal(
            <div
              data-vm-popover-open="true"
              className="fixed inset-0 z-[120] flex items-end bg-black/50 animate-enter"
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
              }}
            >
              <div
                ref={popoverRef}
                role="dialog"
                aria-modal="true"
                aria-label={ariaLabel || t('cat.choose_category')}
                onClick={(e) => e.stopPropagation()}
                style={{ boxShadow: 'var(--vm-shadow-lg)' }}
                className="w-full max-h-[75dvh] rounded-t-2xl bg-surface-elevated border-t border-border-strong flex flex-col pb-safe overflow-hidden"
              >
                <div className="flex items-center justify-between px-4 py-3 border-b border-border-subtle shrink-0">
                  <span className="text-sm font-semibold text-ink">{t('cat.choose_category')}</span>
                  <button
                    type="button"
                    aria-label={t('common.close')}
                    onClick={() => setOpen(false)}
                    className="vm-btn-ghost min-w-[44px] min-h-[44px] -mr-2"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {listBody}
              </div>
            </div>,
            document.body
          )
        : pos
        ? createPortal(
            <div
              ref={popoverRef}
              data-vm-popover-open="true"
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'fixed',
                left: `${pos.left}px`,
                width: `${pos.width}px`,
                ...(pos.flipUp
                  ? { bottom: `${window.innerHeight - pos.top}px` }
                  : { top: `${pos.top}px` }),
                boxShadow: 'var(--vm-shadow-lg)',
                zIndex: 120
              }}
              className="rounded-xl bg-surface-elevated border border-border-strong overflow-hidden animate-enter flex flex-col"
            >
              {listBody}
            </div>,
            document.body
          )
        : null
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel || t('cat.choose_category')}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={
          compact
            ? `inline-flex items-center gap-1.5 px-2 py-1 rounded-[6px] text-xs font-medium transition cursor-pointer max-w-full ${
                color
                  ? `${color.bgClass} ${color.textClass} hover:opacity-85`
                  : 'bg-surface-subtle text-ink-muted hover:bg-surface-hover'
              } ${triggerClassName}`.trim()
            : `vm-btn-secondary px-3 min-h-[44px] sm:min-h-[36px] text-xs justify-between gap-2 max-w-full ${triggerClassName}`.trim()
        }
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          {color && (
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: color.dot }}
            />
          )}
          <span className="truncate">{displayValue}</span>
        </span>
        <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-65" />
      </button>
      {popover}
    </>
  );
};
