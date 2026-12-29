import React from 'react';

export type WashiVariant = 'terracotta' | 'sage' | 'wheat' | 'mist';

export type DailyDoodleId =
  | 'coffee'
  | 'fountainPen'
  | 'teaBookmark'
  | 'pottedPlant'
  | 'studyLamp'
  | 'openNotebook'
  | 'starHourglass';

interface WashiTapeProps {
  variant?: WashiVariant;
  className?: string;
}

const WASHI_CLASS_MAP: Record<WashiVariant, string> = {
  terracotta: 'vm-washi-terracotta',
  sage: 'vm-washi-sage',
  wheat: 'vm-washi-wheat',
  mist: 'vm-washi-mist'
};

export const WashiTape: React.FC<WashiTapeProps> = ({
  variant = 'terracotta',
  className = ''
}) => (
  <span
    aria-hidden="true"
    className={`block ${WASHI_CLASS_MAP[variant] || 'vm-washi-terracotta'} ${className}`}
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
          stroke="var(--vm-leaf-stroke)"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <path
          d="M15 21C11 14 14 8 20 6C21 12 19 18 15 21Z"
          fill="var(--vm-leaf-fill)"
          fillOpacity="0.45"
          stroke="var(--vm-leaf-stroke)"
          strokeWidth="1.15"
          strokeLinejoin="round"
        />
        <path
          d="M25 14C31 15 37 13 41 9C35 8 29 10 25 14Z"
          fill="var(--vm-leaf-fill)"
          fillOpacity="0.45"
          stroke="var(--vm-leaf-stroke)"
          strokeWidth="1.15"
          strokeLinejoin="round"
        />
        <path
          d="M20 26C26 27 32 25 36 21C30 20 24 22 20 26Z"
          fill="var(--vm-leaf-fill)"
          fillOpacity="0.35"
          stroke="var(--vm-leaf-stroke)"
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
        stroke="var(--vm-leaf-stroke)"
        strokeOpacity="0.72"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M28 84C14 76 8 62 12 48C22 58 29 70 28 84Z"
        fill="var(--vm-leaf-fill)"
        fillOpacity="0.36"
        stroke="var(--vm-leaf-stroke)"
        strokeOpacity="0.7"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path
        d="M36 74C52 72 68 62 76 48C60 50 45 58 36 74Z"
        fill="var(--vm-leaf-fill)"
        fillOpacity="0.34"
        stroke="var(--vm-leaf-stroke)"
        strokeOpacity="0.7"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path
        d="M44 54C32 42 29 28 34 16C43 26 48 40 44 54Z"
        fill="var(--vm-leaf-fill)"
        fillOpacity="0.38"
        stroke="var(--vm-leaf-stroke)"
        strokeOpacity="0.7"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path
        d="M55 39C68 38 79 31 86 20C74 21 63 28 55 39Z"
        fill="var(--vm-leaf-fill)"
        fillOpacity="0.32"
        stroke="var(--vm-leaf-stroke)"
        strokeOpacity="0.7"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path
        d="M68 18C66 10 70 5 77 3C78 10 74 16 68 18Z"
        fill="var(--vm-leaf-fill)"
        fillOpacity="0.4"
        stroke="var(--vm-leaf-stroke)"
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
    <path
      d="M39 24C47 24 47 36 38 36"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.65"
      strokeWidth="2.1"
      strokeLinecap="round"
    />
    <path
      d="M11 21H41C41 35 36 44 26 44C16 44 11 35 11 21Z"
      fill="var(--vm-surface-elevated)"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.6"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <ellipse
      cx="26"
      cy="21"
      rx="15"
      ry="3.6"
      fill="var(--vm-coffee-fill)"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.55"
      strokeWidth="1.2"
    />
    <path
      d="M26 35.5C26 35.5 21 32 21 29.2C21 27.6 22.3 26.6 23.6 26.6C24.6 26.6 25.5 27.2 26 28C26.5 27.2 27.4 26.6 28.4 26.6C29.7 26.6 31 27.6 31 29.2C31 32 26 35.5 26 35.5Z"
      fill="var(--vm-accent)"
      fillOpacity="0.82"
    />
  </svg>
);

export const FountainPenDoodle: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 64 56"
    fill="none"
    className={`pointer-events-none select-none ${className}`}
  >
    <path
      d="M12 46C22 45 30 49 42 46C48 44.5 52 46 56 45"
      stroke="var(--vm-accent)"
      strokeOpacity="0.6"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
    <path
      d="M20 35L45 10L53 18L28 43L16 45L20 35Z"
      fill="var(--vm-surface-elevated)"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.68"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <path
      d="M20 35L28 43"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.55"
      strokeWidth="1.2"
    />
    <path
      d="M16 45L24 37"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.55"
      strokeWidth="1.2"
    />
    <circle cx="24" cy="37" r="1.8" fill="var(--vm-accent)" />
    <path
      d="M40 15L48 23"
      stroke="var(--vm-accent)"
      strokeOpacity="0.7"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
  </svg>
);

export const TeaBookmarkDoodle: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 64 56"
    fill="none"
    className={`pointer-events-none select-none ${className}`}
  >
    <path
      d="M24 14C22 10 26 7 24 4"
      stroke="var(--vm-text-muted)"
      strokeOpacity="0.6"
      strokeWidth="1.35"
      strokeLinecap="round"
    />
    <path
      d="M16 20H40V38C40 43 35 46 28 46C21 46 16 43 16 38V20Z"
      fill="var(--vm-surface-elevated)"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.62"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <path
      d="M40 24C47 24 47 34 40 34"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.6"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
    <ellipse
      cx="28"
      cy="20"
      rx="12"
      ry="3"
      fill="var(--vm-leaf-fill)"
      fillOpacity="0.55"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.5"
      strokeWidth="1.1"
    />
    <path
      d="M35 20V32"
      stroke="var(--vm-accent)"
      strokeWidth="1.2"
      strokeLinecap="round"
    />
    <rect
      x="32"
      y="31"
      width="6"
      height="7"
      rx="1"
      fill="var(--vm-accent)"
      fillOpacity="0.72"
    />
  </svg>
);

export const PottedPlantDoodle: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 64 56"
    fill="none"
    className={`pointer-events-none select-none ${className}`}
  >
    <path
      d="M32 30V15"
      stroke="var(--vm-leaf-stroke)"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
    <path
      d="M32 23C24 22 19 16 20 9C27 10 32 16 32 23Z"
      fill="var(--vm-leaf-fill)"
      fillOpacity="0.65"
      stroke="var(--vm-leaf-stroke)"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
    <path
      d="M32 19C39 18 44 12 43 6C37 7 32 12 32 19Z"
      fill="var(--vm-leaf-fill)"
      fillOpacity="0.5"
      stroke="var(--vm-leaf-stroke)"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
    <path
      d="M21 30H43L40 46H24L21 30Z"
      fill="var(--vm-accent)"
      fillOpacity="0.28"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.65"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <rect
      x="19"
      y="27"
      width="26"
      height="4.5"
      rx="1.5"
      fill="var(--vm-surface-elevated)"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.65"
      strokeWidth="1.3"
    />
  </svg>
);

export const StudyLampDoodle: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 64 56"
    fill="none"
    className={`pointer-events-none select-none ${className}`}
  >
    <path
      d="M24 27L16 44H42L34 27"
      fill="var(--vm-warn)"
      fillOpacity="0.16"
    />
    <path
      d="M18 46H38"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.7"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    <path
      d="M28 46V32L39 18"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.65"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M23 26L33 12L44 21L23 26Z"
      fill="var(--vm-surface-elevated)"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.68"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <circle cx="30" cy="24" r="2.2" fill="var(--vm-warn)" />
  </svg>
);

export const OpenNotebookDoodle: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 64 56"
    fill="none"
    className={`pointer-events-none select-none ${className}`}
  >
    <path
      d="M8 16C18 14 27 16 32 21V45C27 40 18 39 8 41V16Z"
      fill="var(--vm-surface-elevated)"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.65"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <path
      d="M56 16C46 14 37 16 32 21V45C37 40 46 39 56 41V16Z"
      fill="var(--vm-surface-subtle)"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.65"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <path
      d="M14 24H26M14 30H24M38 24H50M38 30H47"
      stroke="var(--vm-text-muted)"
      strokeOpacity="0.6"
      strokeWidth="1.25"
      strokeLinecap="round"
    />
    <path
      d="M44 17V27L46.5 25L49 27V17"
      fill="var(--vm-accent)"
      fillOpacity="0.72"
    />
  </svg>
);

export const StarHourglassDoodle: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 64 56"
    fill="none"
    className={`pointer-events-none select-none ${className}`}
  >
    <path
      d="M20 11H44M20 45H44"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.7"
      strokeWidth="2.1"
      strokeLinecap="round"
    />
    <path
      d="M23 12C23 21 30 25 32 28C34 25 41 21 41 12"
      fill="var(--vm-surface-elevated)"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.62"
      strokeWidth="1.35"
    />
    <path
      d="M23 44C23 35 30 31 32 28C34 31 41 35 41 44"
      fill="var(--vm-surface-elevated)"
      stroke="var(--vm-text-secondary)"
      strokeOpacity="0.62"
      strokeWidth="1.35"
    />
    <path
      d="M27 42C28 38 30 36 32 36C34 36 36 38 37 42H27Z"
      fill="var(--vm-warn)"
      fillOpacity="0.55"
    />
    <path
      d="M49 16L50 18.5L52.5 19.5L50 20.5L49 23L48 20.5L45.5 19.5L48 18.5L49 16Z"
      fill="var(--vm-accent)"
      fillOpacity="0.8"
    />
  </svg>
);

export const DailyMarginalia: React.FC<{ id: DailyDoodleId; className?: string }> = ({
  id,
  className = ''
}) => {
  switch (id) {
    case 'fountainPen':
      return <FountainPenDoodle className={className} />;
    case 'teaBookmark':
      return <TeaBookmarkDoodle className={className} />;
    case 'pottedPlant':
      return <PottedPlantDoodle className={className} />;
    case 'studyLamp':
      return <StudyLampDoodle className={className} />;
    case 'openNotebook':
      return <OpenNotebookDoodle className={className} />;
    case 'starHourglass':
      return <StarHourglassDoodle className={className} />;
    case 'coffee':
    default:
      return <CoffeeDoodle className={className} />;
  }
};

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
      stroke="var(--vm-leaf-stroke)"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <path
      d="M16 17C11 17 7 13 7 8C12 8 16 11 16 17Z"
      fill="var(--vm-leaf-fill)"
      stroke="var(--vm-leaf-stroke)"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <path
      d="M16 14C20 14 25 10.5 25 6C20.5 6 16 9 16 14Z"
      fill="var(--vm-leaf-fill)"
      fillOpacity="0.72"
      stroke="var(--vm-leaf-stroke)"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
  </svg>
);
