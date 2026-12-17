import { ASPECT_MAX, ASPECT_MIN } from './spacing';

/** The wrap widths Shift+wheel runs between, in em (characters of full-width text). */
export const WRAP_MIN = 13.75;
export const WRAP_MAX = 35;

/** A look setting while the wheel turns it: the aspect (Alt+wheel) or the wrap width. */
export type Adjusting = { kind: 'aspect'; value: number } | { kind: 'wrap'; value: number };

/** Wheel pixels per step: a mouse notch is about 100. */
const ASPECT_PER_PX = 0.1;
const WRAP_PER_PX = 0.01;

/**
 * One turn of Shift+wheel (wrap) or Alt+wheel (aspect), shared by the editor and the viewer
 *. `start` is the running value, finer than the steps it is rounded
 * to; rolled away (negative delta) is tall, or a wider wrap. Returns the new running value and
 * the value to apply: aspect in 5s, wrap in half characters with the ends as they are.
 */
export function turnAdjust(
  start: Adjusting,
  delta: number,
): { running: Adjusting; shown: Adjusting } {
  if (start.kind === 'aspect') {
    const value = Math.min(ASPECT_MAX, Math.max(ASPECT_MIN, start.value - delta * ASPECT_PER_PX));
    return {
      running: { kind: 'aspect', value },
      shown: { kind: 'aspect', value: Math.round(value / 5) * 5 },
    };
  }
  const value = Math.min(WRAP_MAX, Math.max(WRAP_MIN, start.value - delta * WRAP_PER_PX));
  // Half steps, but the ends as they are: 13.75 would round to 14.
  const shown =
    value === WRAP_MIN || value === WRAP_MAX
      ? value
      : Math.min(WRAP_MAX, Math.max(WRAP_MIN, Math.round(value * 2) / 2));
  return { running: { kind: 'wrap', value }, shown: { kind: 'wrap', value: shown } };
}
