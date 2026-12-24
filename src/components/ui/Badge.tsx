import React from 'react';

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warn' | 'danger' | 'info';

const TONE_CLASS: Record<BadgeTone, string> = {
  neutral: 'bg-surface-subtle text-ink-secondary border border-border-subtle',
  accent: 'bg-accent-soft text-accent-text',
  success: 'bg-success-soft text-success',
  warn: 'bg-warn-soft text-warn',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info'
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export const Badge: React.FC<BadgeProps> = ({ tone = 'neutral', className = '', ...props }) => {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] text-xs font-medium leading-tight whitespace-nowrap ${TONE_CLASS[tone]} ${className}`.trim()}
      {...props}
    />
  );
};
