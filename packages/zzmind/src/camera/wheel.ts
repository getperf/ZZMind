/**
 * Shift+wheel (wrap) and Alt+wheel (aspect) go here instead of zooming, with the turn in pixels
 * (negative: rolled away).
 */
export type WheelAdjust = (kind: 'aspect' | 'wrap', delta: number) => void;

/** A wheel turn in pixels, whatever axis and unit it came in. */
export function wheelDelta(event: Pick<WheelEvent, 'deltaX' | 'deltaY' | 'deltaMode'>): number {
  // Chromium turns Shift+wheel into a horizontal scroll: the turn then arrives as deltaX.
  const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
  // DOM_DELTA_LINE and DOM_DELTA_PAGE, as Firefox sends for a mouse wheel.
  return delta * (event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? 800 : 1);
}
