import { RefObject, useEffect, useRef } from 'react';

export interface UseDialogA11yOptions {
  onEscape?: () => void;
}

interface DialogStackEntry {
  token: symbol;
  containerRef?: RefObject<HTMLElement | null>;
}

interface SavedInertState {
  hadInertAttr: boolean;
  prevInertProp: boolean;
  prevAriaHidden: string | null;
}

export interface MinimalDomNode {
  tagName?: string;
  parentElement: MinimalDomNode | null;
  children: ArrayLike<MinimalDomNode>;
  isConnected?: boolean;
  inert?: boolean;
  getAttribute: (name: string) => string | null;
  setAttribute: (name: string, value: string) => void;
  removeAttribute: (name: string) => void;
  hasAttribute?: (name: string) => boolean;
}

const SKIP_INERT_TAGS = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'TEMPLATE', 'NOSCRIPT']);
const activeDialogStack: DialogStackEntry[] = [];
const managedInertElements = new Map<MinimalDomNode, SavedInertState>();

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(', ');

/**
 * Pure helper to diff and apply ancestor-sibling `inert` + `aria-hidden="true"` (M-C2).
 * Safe for inline (non-portal) modals: never marks `#root` or the active dialog's ancestors inert.
 * Exported for Node unit tests.
 */
export function syncInertForElement(
  activeContainer: MinimalDomNode | null,
  bodyNode: MinimalDomNode | null,
  managed: Map<MinimalDomNode, SavedInertState> = managedInertElements
): void {
  const nextInertSet = new Set<MinimalDomNode>();

  if (activeContainer && bodyNode) {
    let current: MinimalDomNode | null = activeContainer;
    while (current && current !== bodyNode) {
      const parent: MinimalDomNode | null = current.parentElement;
      if (!parent) break;
      const siblings: MinimalDomNode[] = Array.from(parent.children || []);
      for (const sibling of siblings) {
        if (sibling === current) continue;
        const tag = String(sibling.tagName || '').toUpperCase();
        if (SKIP_INERT_TAGS.has(tag)) continue;
        nextInertSet.add(sibling);
      }
      current = parent;
    }
  }

  // Restore any elements no longer needing inert/aria-hidden
  for (const [el, saved] of Array.from(managed.entries())) {
    if (!nextInertSet.has(el)) {
      if ('inert' in el) {
        el.inert = saved.prevInertProp;
      }
      if (!saved.hadInertAttr) {
        el.removeAttribute('inert');
      } else {
        el.setAttribute('inert', '');
      }
      if (saved.prevAriaHidden === null) {
        el.removeAttribute('aria-hidden');
      } else {
        el.setAttribute('aria-hidden', saved.prevAriaHidden);
      }
      managed.delete(el);
    }
  }

  // Snapshot and apply inert + aria-hidden to new background siblings
  for (const el of nextInertSet) {
    if (managed.has(el)) continue;
    const hadInertAttr =
      typeof el.hasAttribute === 'function'
        ? el.hasAttribute('inert')
        : el.getAttribute('inert') !== null;
    const saved: SavedInertState = {
      hadInertAttr,
      prevInertProp: Boolean(el.inert),
      prevAriaHidden: el.getAttribute('aria-hidden')
    };
    managed.set(el, saved);
    if ('inert' in el) {
      el.inert = true;
    }
    el.setAttribute('inert', '');
    el.setAttribute('aria-hidden', 'true');
  }
}

function syncInertBackground(): void {
  if (typeof document === 'undefined' || !document.body) return;
  let activeContainer: HTMLElement | null = null;
  for (let i = activeDialogStack.length - 1; i >= 0; i--) {
    const el = activeDialogStack[i].containerRef?.current;
    if (el && (el.isConnected || document.body.contains(el))) {
      activeContainer = el;
      break;
    }
  }
  syncInertForElement(activeContainer, document.body, managedInertElements);
}

/**
 * Pure Tab/Shift+Tab trap resolver (exported for Node unit tests).
 * Correctly wraps when initial focus rests on `container` itself (prevents Shift+Tab escape).
 */
export function resolveTabTrapAction(params: {
  shiftKey: boolean;
  active: unknown;
  container: unknown;
  focusables: unknown[];
}): 'none' | 'focus-container' | 'focus-first' | 'focus-last' {
  const { shiftKey, active, container, focusables } = params;
  if (!focusables.length) return 'focus-container';
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const isInside =
    active === container || focusables.includes(active);

  if (shiftKey) {
    if (!active || active === container || active === first || !isInside) {
      return 'focus-last';
    }
    return 'none';
  }
  if (!active || active === container || active === last || !isInside) {
    return 'focus-first';
  }
  return 'none';
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.getAttribute('aria-hidden') === 'true') return false;
    if (typeof el.closest === 'function' && el.closest('[inert]')) return false;
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  });
}

/**
 * Shared dialog accessibility hook (#16 / #22 / M-C1 / M-C2):
 * - Tracks stacked dialogs with a module-level stack so Escape only acts on the topmost dialog.
 * - Supports optional `options.onEscape` without re-running effect / interrupting inline edits.
 * - Marks background ancestor-siblings `inert` + `aria-hidden="true"` safely with diffing & restore.
 * - Focuses the dialog container (not the close button) unless an `autoFocus` element already has focus.
 * - Traps Tab / Shift+Tab inside containerRef (including when focused on container itself).
 * - Restores focus to the previously focused element after un-inerting when the topmost dialog closes.
 */
export function useDialogA11y(
  isOpen: boolean,
  onClose: () => void,
  containerRef?: RefObject<HTMLElement | null>,
  options?: UseDialogA11yOptions
): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onEscapeRef = useRef(options?.onEscape);
  onEscapeRef.current = options?.onEscape;

  useEffect(() => {
    if (!isOpen) return;
    const token = Symbol('dialog');

    // Capture prevFocused BEFORE applying inert so blurring background doesn't lose the trigger element
    const prevFocused =
      typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;

    activeDialogStack.push({ token, containerRef });
    syncInertBackground();

    // Move initial focus to container itself (unless an autoFocus control inside already won)
    const rafId =
      typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame(() => {
            if (activeDialogStack[activeDialogStack.length - 1]?.token !== token) return;
            const container = containerRef?.current;
            if (!container) return;
            const active = document.activeElement as HTMLElement | null;
            if (active && container.contains(active)) return;
            const canFocusContainer =
              container.hasAttribute('tabindex') || container.tabIndex >= 0;
            const focusables = getFocusableElements(container);
            const target = canFocusContainer ? container : (focusables[0] || container);
            try {
              target.focus({ preventScroll: true });
            } catch {
              try {
                target.focus();
              } catch {
                // ignore
              }
            }
          })
        : null;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (activeDialogStack[activeDialogStack.length - 1]?.token !== token) return;

      if (e.key === 'Escape') {
        if (e.isComposing || (e as any).keyCode === 229) return;
        // Let an open nested popover/combobox handle Escape first before dismissing the dialog
        if (
          typeof document !== 'undefined' &&
          document.querySelector('[data-vm-popover-open="true"]')
        ) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        if (onEscapeRef.current) {
          onEscapeRef.current();
        } else {
          onCloseRef.current();
        }
        return;
      }

      if (e.key === 'Tab') {
        const container = containerRef?.current;
        if (!container) return;
        const focusables = getFocusableElements(container);
        const active = document.activeElement as HTMLElement | null;
        const insideOrActive = active && container.contains(active) ? active : null;
        const action = resolveTabTrapAction({
          shiftKey: e.shiftKey,
          active: insideOrActive,
          container,
          focusables
        });
        if (action === 'focus-container') {
          e.preventDefault();
          container.focus();
        } else if (action === 'focus-first') {
          e.preventDefault();
          focusables[0].focus();
        } else if (action === 'focus-last') {
          e.preventDefault();
          focusables[focusables.length - 1].focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      if (rafId !== null && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('keydown', handleKeyDown, true);

      const topBeforePop = activeDialogStack[activeDialogStack.length - 1]?.token;
      const wasTop = topBeforePop === token;
      const idx = activeDialogStack.findIndex((entry) => entry.token === token);
      if (idx !== -1) activeDialogStack.splice(idx, 1);

      // MUST un-inert BEFORE restoring focus to prevFocused
      syncInertBackground();

      if (
        wasTop &&
        prevFocused &&
        typeof prevFocused.focus === 'function' &&
        document.contains(prevFocused)
      ) {
        try {
          prevFocused.focus();
        } catch {
          // ignore
        }
      }
    };
  }, [isOpen, containerRef]);
}
