import React from 'react';

interface WashiTapeProps {
  variant?: 'terracotta' | 'sage';
  className?: string;
}

export const WashiTape: React.FC<WashiTapeProps> = ({
  variant = 'terracotta',
  className = ''
}) => (
  <span
    aria-hidden="true"
    className={`block ${variant === 'sage' ? 'vm-washi-sage' : 'vm-washi-terracotta'} ${className}`}
  />
);

export const BrushUnderline: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 260 16"
    fill="none"
    preserveAspectRatio="none"
    className={`pointer-events-none select-none ${className}`}
  >
    <path
      d="M4 11C52 6.5 148 4.2 256 9.5"
      stroke="var(--vm-accent)"
      strokeOpacity="0.62"
      strokeWidth="3.2"
      strokeLinecap="round"
    />
    <path
      d="M28 13.5C90 10 185 8.5 236 12"
      stroke="var(--vm-accent)"
      strokeOpacity="0.28"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </svg>
);

export const BotanicalSprig: React.FC<{
  variant?: 'small' | 'branch';
  className?: string;
}> = ({ variant = 'small', className = '' }) => {
  if (variant === 'small') {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 46 34"
        fill="none"
        className={`pointer-events-none select-none ${className}`}
      >
        <path
          d="M5 30C12 22 22 14 38 6"
          stroke="#6A7F58"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <path
          d="M15 21C11 14 14 8 20 6C21 12 19 18 15 21Z"
          fill="#A9BA94"
          fillOpacity="0.45"
          stroke="#6A7F58"
          strokeWidth="1.15"
          strokeLinejoin="round"
        />
        <path
          d="M25 14C31 15 37 13 41 9C35 8 29 10 25 14Z"
          fill="#A9BA94"
          fillOpacity="0.45"
          stroke="#6A7F58"
          strokeWidth="1.15"
          strokeLinejoin="round"
        />
        <path
          d="M20 26C26 27 32 25 36 21C30 20 24 22 20 26Z"
          fill="#A9BA94"
          fillOpacity="0.35"
          stroke="#6A7F58"
          strokeWidth="1.05"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 92 118"
      fill="none"
      className={`pointer-events-none select-none ${className}`}
    >
      <path
        d="M14 108C28 74 44 46 72 14"
        stroke="#6B785A"
        strokeOpacity="0.72"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M28 84C14 76 8 62 12 48C22 58 29 70 28 84Z"
        fill="#A9B794"
        fillOpacity="0.36"
        stroke="#6B785A"
        strokeOpacity="0.7"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path
        d="M36 74C52 72 68 62 76 48C60 50 45 58 36 74Z"
        fill="#A9B794"
        fillOpacity="0.34"
        stroke="#6B785A"
        strokeOpacity="0.7"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path
        d="M44 54C32 42 29 28 34 16C43 26 48 40 44 54Z"
        fill="#A9B794"
        fillOpacity="0.38"
        stroke="#6B785A"
        strokeOpacity="0.7"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path
        d="M55 39C68 38 79 31 86 20C74 21 63 28 55 39Z"
        fill="#A9B794"
        fillOpacity="0.32"
        stroke="#6B785A"
        strokeOpacity="0.7"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path
        d="M68 18C66 10 70 5 77 3C78 10 74 16 68 18Z"
        fill="#A9B794"
        fillOpacity="0.4"
        stroke="#6B785A"
        strokeOpacity="0.7"
        strokeWidth="1.05"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const CoffeeDoodle: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 64 56"
    fill="none"
    className={`pointer-events-none select-none ${className}`}
  >
    {/* Steam curls */}
    <path
      d="M20 14C18 10 22 8 20 4"
      stroke="var(--vm-text-muted)"
      strokeOpacity="0.65"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
    <path
      d="M28 13C26 9 30 7 28 3"
      stroke="var(--vm-text-muted)"
      strokeOpacity="0.65"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
    {/* Saucer */}
    <ellipse
      cx="26"
      cy="46"
      rx="19"
      ry="4.5"
      fill="var(--vm-surface-subtle)"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.45"
      strokeWidth="1.3"
    />
    {/* Cup handle */}
    <path
      d="M39 24C47 24 47 36 38 36"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.65"
      strokeWidth="2.1"
      strokeLinecap="round"
    />
    {/* Cup body */}
    <path
      d="M11 21H41C41 35 36 44 26 44C16 44 11 35 11 21Z"
      fill="var(--vm-surface-elevated)"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.6"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    {/* Coffee rim */}
    <ellipse
      cx="26"
      cy="21"
      rx="15"
      ry="3.6"
      fill="#7A5236"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.55"
      strokeWidth="1.2"
    />
    {/* Small terracotta heart on cup */}
    <path
      d="M26 35.5C26 35.5 21 32 21 29.2C21 27.6 22.3 26.6 23.6 26.6C24.6 26.6 25.5 27.2 26 28C26.5 27.2 27.4 26.6 28.4 26.6C29.7 26.6 31 27.6 31 29.2C31 32 26 35.5 26 35.5Z"
      fill="var(--vm-accent)"
      fillOpacity="0.82"
    />
  </svg>
);

export const HandDrawnHeart: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 28 26"
    fill="none"
    className={`pointer-events-none select-none ${className}`}
  >
    <path
      d="M14.2 22.4C13.8 22.2 4.6 15.8 4.4 9.7C4.2 6 7 3.8 10 4.2C12 4.5 13.4 5.9 14.1 7.6C14.8 5.6 16.5 3.9 18.8 4C21.8 4.1 24 6.6 23.6 10.2C23.1 15.6 14.6 22 14.2 22.4Z"
      stroke="var(--vm-accent)"
      strokeOpacity="0.82"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const CurvedArrow: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 34 18"
    fill="none"
    className={`pointer-events-none select-none ${className}`}
  >
    <path
      d="M30 4C23 11 14 13 4 11"
      stroke="var(--vm-text-muted)"
      strokeOpacity="0.8"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
    <path
      d="M9 7L4 11L9 14.5"
      stroke="var(--vm-text-muted)"
      strokeOpacity="0.8"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const SproutIcon: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 32 32"
    fill="none"
    className={`pointer-events-none select-none ${className}`}
  >
    <path
      d="M16 26V14"
      stroke="#5C7A52"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <path
      d="M16 17C11 17 7 13 7 8C12 8 16 11 16 17Z"
      fill="#9DB88D"
      stroke="#5C7A52"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <path
      d="M16 14C20 14 25 10.5 25 6C20.5 6 16 9 16 14Z"
      fill="#B7CCA6"
      stroke="#5C7A52"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
  </svg>
);
