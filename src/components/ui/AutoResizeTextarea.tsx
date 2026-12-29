import React, { useLayoutEffect, useRef } from 'react';

export interface AutoResizeTextareaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'rows'> {
  maxHeight?: number;
  minRows?: number;
}

export const AutoResizeTextarea: React.FC<AutoResizeTextareaProps> = ({
  value,
  maxHeight = 120,
  minRows = 1,
  className = '',
  style,
  ...props
}) => {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    const next = Math.min(maxHeight, el.scrollHeight);
    el.style.height = `${next}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [value, maxHeight]);

  return (
    <textarea
      ref={ref}
      rows={minRows}
      value={value}
      style={{ maxHeight: `${maxHeight}px`, ...style }}
      className={`vm-input resize-none leading-relaxed ${className}`.trim()}
      {...props}
    />
  );
};
