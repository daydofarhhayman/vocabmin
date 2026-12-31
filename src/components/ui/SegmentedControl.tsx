import React, { useLayoutEffect, useRef, useState, useCallback, useEffect } from 'react';

export interface SegmentedOption<T extends string = string> {
  value: T;
  label: React.ReactNode;
  ariaLabel?: string;
  title?: string;
  disabled?: boolean;
}

export type SegmentedControlSize = 'sm' | 'md' | 'card';
export type SegmentedControlLayout = 'row' | 'grid-2-4';
export type SegmentedControlVariant = 'paper' | 'accent';

export interface SegmentedControlProps<T extends string = string> {
  value: T;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
  size?: SegmentedControlSize;
  layout?: SegmentedControlLayout;
  variant?: SegmentedControlVariant;
  fullWidth?: boolean;
  ariaLabel?: string;
  className?: string;
}

interface ThumbRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function SegmentedControl<T extends string = string>({
  value,
  options,
  onChange,
  size = 'sm',
  layout = 'row',
  variant = 'paper',
  fullWidth = false,
  ariaLabel,
  className = ''
}: SegmentedControlProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const hasMeasuredRef = useRef(false);

  const [thumb, setThumb] = useState<ThumbRect | null>(null);
  const [animateThumb, setAnimateThumb] = useState(false);

  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );

  const measure = useCallback(() => {
    const btn = btnRefs.current[activeIdx];
    const container = containerRef.current;
    if (!btn || !container) {
      setThumb(null);
      return;
    }
    const next: ThumbRect = {
      x: btn.offsetLeft,
      y: btn.offsetTop,
      w: btn.offsetWidth,
      h: btn.offsetHeight
    };
    if (next.w === 0 || next.h === 0) return;

    setThumb(next);
    if (!hasMeasuredRef.current) {
      hasMeasuredRef.current = true;
      window.requestAnimationFrame(() => setAnimateThumb(true));
    }
  }, [activeIdx]);

  useLayoutEffect(() => {
    measure();
  }, [measure, options.length]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => measure());
      ro.observe(container);
      btnRefs.current.forEach((el) => el && ro?.observe(el));
    }

    const onResize = () => measure();
    window.addEventListener('resize', onResize);

    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) measure();
      });
    }

    return () => {
      cancelled = true;
      ro?.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [measure, options.length]);

  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    const count = options.length;
    if (count === 0) return;
    let nextIdx: number | null = null;

    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIdx = (idx + 1) % count;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIdx = (idx - 1 + count) % count;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = count - 1;
    }

    if (nextIdx === null) return;
    e.preventDefault();

    for (let step = 0; step < count; step++) {
      const candidate = options[nextIdx];
      if (!candidate.disabled) {
        onChange(candidate.value);
        btnRefs.current[nextIdx]?.focus();
        break;
      }
      nextIdx =
        e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'End'
          ? (nextIdx - 1 + count) % count
          : (nextIdx + 1) % count;
    }
  };

  const concentricStyle = (
    size === 'sm'
      ? { '--vm-pad': '2px', '--vm-r-inner': '6px' }
      : { '--vm-pad': '4px', '--vm-r-inner': '8px' }
  ) as React.CSSProperties;

  const containerLayoutClass =
    layout === 'grid-2-4'
      ? 'grid grid-cols-2 sm:grid-cols-4 gap-1 w-full'
      : fullWidth
      ? 'flex w-full'
      : 'inline-flex';

  const btnSizeClass =
    size === 'card'
      ? 'flex-col justify-center gap-1.5 min-h-[64px] px-2.5 py-2 text-xs font-medium'
      : size === 'md'
      ? 'px-3 min-h-[38px] sm:min-h-[32px] py-1 text-xs font-semibold whitespace-nowrap'
      : 'px-2.5 min-h-[36px] sm:min-h-[30px] text-xs font-medium whitespace-nowrap';

  const activeFallbackClass =
    variant === 'accent'
      ? 'bg-accent-soft border border-accent text-accent-text'
      : 'bg-surface-elevated border border-border-subtle text-ink shadow-xs';

  const activeTextClass =
    variant === 'accent' ? 'text-accent-text font-semibold' : 'text-ink font-semibold';

  const inactiveTextClass = 'text-ink-muted hover:text-ink';

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      style={concentricStyle}
      className={`vm-concentric relative bg-surface-subtle border border-border-subtle select-none ${containerLayoutClass} ${className}`.trim()}
    >
      {thumb && (
        <span
          aria-hidden="true"
          className={`vm-segmented-thumb ${
            variant === 'accent' ? 'vm-segmented-thumb-accent' : ''
          } ${animateThumb ? '' : 'vm-segmented-thumb-no-anim'}`.trim()}
          style={{
            width: `${thumb.w}px`,
            height: `${thumb.h}px`,
            transform: `translate3d(${thumb.x}px, ${thumb.y}px, 0)`
          }}
        />
      )}

      {options.map((opt, idx) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              btnRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={opt.ariaLabel}
            title={opt.title}
            disabled={opt.disabled}
            tabIndex={active ? 0 : -1}
            onClick={() => !opt.disabled && onChange(opt.value)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`vm-concentric-inner relative z-10 inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
              fullWidth && layout === 'row' ? 'flex-1 min-w-0' : ''
            } ${btnSizeClass} ${
              active
                ? thumb
                  ? activeTextClass
                  : activeFallbackClass
                : inactiveTextClass
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
