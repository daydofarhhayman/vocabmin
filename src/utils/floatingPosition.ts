export interface FloatingRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

export interface FloatingMenuPositionOptions {
  anchor: FloatingRect;
  viewportWidth: number;
  viewportHeight: number;
  menuWidth: number;
  align?: 'left' | 'right';
  gap?: number;
  padding?: number;
  topSafeInset?: number;
  bottomSafeInset?: number;
  minSpaceBeforeFlip?: number;
  preferredMaxHeight?: number;
  minMaxHeight?: number;
  chromeHeight?: number;
}

export interface FloatingMenuPositionResult {
  placement: 'top' | 'bottom';
  flipUp: boolean;
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

/**
 * Computes edge-aware placement for dropdowns / popovers so they flip upward
 * when the lower viewport (including mobile nav safe inset) is tight and clamp
 * horizontally within the viewport.
 */
export function computeFloatingMenuPosition({
  anchor,
  viewportWidth,
  viewportHeight,
  menuWidth,
  align = 'left',
  gap = 6,
  padding = 8,
  topSafeInset = 16,
  bottomSafeInset = 16,
  minSpaceBeforeFlip = 180,
  preferredMaxHeight = 260,
  minMaxHeight = 120,
  chromeHeight = 0
}: FloatingMenuPositionOptions): FloatingMenuPositionResult {
  const width = Math.min(menuWidth, Math.max(0, viewportWidth - padding * 2));
  const spaceBelow = Math.max(0, viewportHeight - bottomSafeInset - anchor.bottom - gap);
  const spaceAbove = Math.max(0, anchor.top - topSafeInset - gap);
  const flipUp = spaceBelow < minSpaceBeforeFlip && spaceAbove > spaceBelow;
  const availableH = flipUp ? spaceAbove : spaceBelow;
  const maxHeight = Math.min(preferredMaxHeight, Math.max(minMaxHeight, availableH - chromeHeight));

  let left = align === 'right' ? anchor.right - width : anchor.left;
  left = Math.max(padding, Math.min(left, viewportWidth - width - padding));

  return {
    placement: flipUp ? 'top' : 'bottom',
    flipUp,
    top: flipUp ? anchor.top - gap : anchor.bottom + gap,
    left,
    width,
    maxHeight
  };
}

export interface SelectionTooltipPositionOptions {
  selectionRect: FloatingRect;
  viewportWidth: number;
  viewportHeight: number;
  tooltipWidth: number;
  tooltipHeight: number;
  gap?: number;
  padding?: number;
  topSafeInset?: number;
  bottomSafeInset?: number;
}

export interface SelectionTooltipPositionResult {
  placement: 'top' | 'bottom';
  top: number;
  left: number;
}

/**
 * Computes fixed coordinates for the reader selection tooltip.
 * Defaults above the selected text; automatically flips below when the top
 * edge is too close so the tooltip never covers the highlighted text.
 */
export function computeSelectionTooltipPosition({
  selectionRect,
  viewportWidth,
  viewportHeight,
  tooltipWidth,
  tooltipHeight,
  gap = 10,
  padding = 10,
  topSafeInset = 16,
  bottomSafeInset = 16
}: SelectionTooltipPositionOptions): SelectionTooltipPositionResult {
  const spaceAbove = selectionRect.top - topSafeInset - gap;
  const spaceBelow = viewportHeight - bottomSafeInset - selectionRect.bottom - gap;
  const placeBelow = spaceAbove < tooltipHeight && spaceBelow >= spaceAbove;

  const rawTop = placeBelow
    ? selectionRect.bottom + gap
    : selectionRect.top - gap - tooltipHeight;

  const minTop = topSafeInset;
  const maxTop = Math.max(minTop, viewportHeight - bottomSafeInset - tooltipHeight);
  const top = Math.max(minTop, Math.min(rawTop, maxTop));

  const centerX = selectionRect.left + selectionRect.width / 2;
  const rawLeft = centerX - tooltipWidth / 2;
  const maxLeft = Math.max(padding, viewportWidth - tooltipWidth - padding);
  const left = Math.max(padding, Math.min(rawLeft, maxLeft));

  return {
    placement: placeBelow ? 'bottom' : 'top',
    top,
    left
  };
}
