import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useI18n } from '../../i18n';

export interface HoldButtonProps {
  onComplete: () => void;
  durationMs?: number;
  children: React.ReactNode;
  ariaLabel?: string;
  title?: string;
  className?: string;
  disabled?: boolean;
  hintText?: string;
  confirmText?: string;
  /** Compact icon-only mode keeps width minimal while announcing state via aria-live */
  iconOnly?: boolean;
}

const SHORT_PRESS_THRESHOLD_MS = 250;
const ARMED_TIMEOUT_MS = 4000;
const HINT_TIMEOUT_MS = 1800;

/**
 * Hold-to-confirm button (#13):
 * - Pointer hold fills slowly (default 1.2s linear) and retracts quickly (0.2s) on cancel/release.
 * - Accessible alternative path: short keyboard Enter/Space press, screen-reader click (detail === 0),
 *   or prefers-reduced-motion enters an armed double-press state with Escape to cancel.
 */
export const HoldButton: React.FC<HoldButtonProps> = ({
  onComplete,
  durationMs = 1200,
  children,
  ariaLabel,
  title,
  className = '',
  disabled = false,
  hintText,
  confirmText,
  iconOnly = false
}) => {
  const { t } = useI18n();
  const [holding, setHolding] = useState(false);
  const [armed, setArmed] = useState(false);
  const [showHint, setShowHint] = useState(false);

  const holdTimerRef = useRef<number | null>(null);
  const armTimerRef = useRef<number | null>(null);
  const hintTimerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);
  const completedRef = useRef(false);
  const pointerActiveRef = useRef(false);
  const keyActiveRef = useRef(false);

  const resolvedHint = hintText ?? t('hold.hint');
  const resolvedConfirm = confirmText ?? t('hold.confirm_again');

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const clearArmTimer = useCallback(() => {
    if (armTimerRef.current !== null) {
      window.clearTimeout(armTimerRef.current);
      armTimerRef.current = null;
    }
  }, []);

  const clearHintTimer = useCallback(() => {
    if (hintTimerRef.current !== null) {
      window.clearTimeout(hintTimerRef.current);
      hintTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearHoldTimer();
      clearArmTimer();
      clearHintTimer();
    };
  }, [clearHoldTimer, clearArmTimer, clearHintTimer]);

  const prefersReducedMotion = () =>
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const triggerComplete = useCallback(() => {
    completedRef.current = true;
    pointerActiveRef.current = false;
    keyActiveRef.current = false;
    clearHoldTimer();
    clearArmTimer();
    clearHintTimer();
    setHolding(false);
    setArmed(false);
    setShowHint(false);
    onComplete();
  }, [clearArmTimer, clearHintTimer, clearHoldTimer, onComplete]);

  const enterArmed = useCallback(() => {
    setHolding(false);
    setShowHint(false);
    setArmed(true);
    clearArmTimer();
    armTimerRef.current = window.setTimeout(() => {
      setArmed(false);
    }, ARMED_TIMEOUT_MS);
  }, [clearArmTimer]);

  const flashHint = useCallback(() => {
    setShowHint(true);
    clearHintTimer();
    hintTimerRef.current = window.setTimeout(() => {
      setShowHint(false);
    }, HINT_TIMEOUT_MS);
  }, [clearHintTimer]);

  const startHold = () => {
    if (disabled) return;
    if (prefersReducedMotion()) {
      return;
    }
    completedRef.current = false;
    startTimeRef.current = Date.now();
    setHolding(true);
    setShowHint(false);
    clearHoldTimer();
    holdTimerRef.current = window.setTimeout(() => {
      triggerComplete();
    }, durationMs);
  };

  const cancelHold = (showShortHint: boolean, allowArmOnShortPress: boolean) => {
    const startedAt = startTimeRef.current;
    startTimeRef.current = null;
    clearHoldTimer();
    setHolding(false);

    if (completedRef.current || startedAt === null) {
      completedRef.current = false;
      return;
    }

    const elapsed = Date.now() - startedAt;
    if (elapsed < SHORT_PRESS_THRESHOLD_MS) {
      if (allowArmOnShortPress) {
        if (armed) {
          triggerComplete();
        } else {
          enterArmed();
        }
      } else if (showShortHint) {
        flashHint();
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled || e.button !== 0) return;
    if (armed) {
      // Allow clicking immediately to confirm when already armed via keyboard/reduced-motion
      e.preventDefault();
      triggerComplete();
      return;
    }
    if (prefersReducedMotion()) {
      return;
    }
    pointerActiveRef.current = true;
    startHold();
  };

  const handlePointerUp = () => {
    if (!pointerActiveRef.current) return;
    pointerActiveRef.current = false;
    cancelHold(true, false);
  };

  const handlePointerLeave = () => {
    if (!pointerActiveRef.current) return;
    pointerActiveRef.current = false;
    cancelHold(false, false);
  };

  const handlePointerCancel = () => {
    if (!pointerActiveRef.current) return;
    pointerActiveRef.current = false;
    cancelHold(false, false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'Escape' && (armed || holding)) {
      e.preventDefault();
      clearHoldTimer();
      clearArmTimer();
      setHolding(false);
      setArmed(false);
      keyActiveRef.current = false;
      startTimeRef.current = null;
      return;
    }
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault();
      if (armed) {
        triggerComplete();
        return;
      }
      if (prefersReducedMotion()) {
        enterArmed();
        return;
      }
      keyActiveRef.current = true;
      startHold();
    }
  };

  const handleKeyUp = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (!keyActiveRef.current) return;
      keyActiveRef.current = false;
      cancelHold(false, true);
    }
  };

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled) return;
    // Screen reader / programmatic activation (detail === 0) or reduced motion
    if (e.detail === 0 || prefersReducedMotion()) {
      if (armed) {
        triggerComplete();
      } else {
        enterArmed();
      }
    }
  };

  const liveMessage = armed ? resolvedConfirm : showHint ? resolvedHint : '';
  const baseLabel = ariaLabel || title || resolvedHint;
  const fullTitle = armed
    ? resolvedConfirm
    : title
    ? `${title} (${resolvedHint})`
    : resolvedHint;

  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={armed ? `${baseLabel} — ${resolvedConfirm}` : `${baseLabel} (${t('hold.aria_hint')})`}
      title={fullTitle}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      onPointerCancel={handlePointerCancel}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      onClick={handleClick}
      onContextMenu={(e) => e.preventDefault()}
      style={{ '--vm-hold-duration': `${durationMs}ms` } as React.CSSProperties}
      className={`relative overflow-hidden select-none touch-none cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
        armed ? 'ring-1 ring-danger text-danger bg-danger-soft' : ''
      } ${className}`.trim()}
    >
      <span
        aria-hidden="true"
        className={`vm-hold-fill ${holding ? 'is-holding' : ''}`.trim()}
      />
      <span className="relative z-10 inline-flex items-center justify-center gap-1.5">
        {iconOnly ? (
          children
        ) : armed ? (
          <span className="font-semibold text-danger">{resolvedConfirm}</span>
        ) : showHint ? (
          <span className="text-danger font-medium">{resolvedHint}</span>
        ) : (
          children
        )}
      </span>
      <span className="sr-only" aria-live="polite">
        {liveMessage}
      </span>
    </button>
  );
};
