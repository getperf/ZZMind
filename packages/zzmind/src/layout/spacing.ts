import type { LayoutOptions } from './types';

/**
 * Density only: horizontal and vertical gaps move apart, never wrap width or font size. Each
 * axis is a slider position from 0 to 100; the toolbar offers a few steps of it.
 */
export interface SpacingControl {
  hspace: number;
  vspace: number;
  /** Absolute px values that stop following the slider. */
  overrides: Partial<Pick<LayoutOptions, 'hgap' | 'vgap'>>;
}
/**
 * Tight siblings read best on both tall and wide maps (docs/adjust-ui.md). A wider horizontal
 * gap reads well on a tall map but runs a wide map's sides off screen, so the default stays at
 * the middle step.
 */
export const DEFAULT_SPACING: SpacingControl = {
  hspace: 50,
  vspace: 0,
  overrides: {},
};

/** Gaps follow the font size (em-based); the anchors are px at 16px. */
export function spacingOptions(control: SpacingControl, fontSize = 16) {
  const interpolate = (position: number, min: number, middle: number, max: number) => {
    const value = Math.min(100, Math.max(0, position));
    return value <= 25
      ? min + ((middle - min) * value) / 25
      : middle + ((max - middle) * (value - 25)) / 75;
  };
  const em = (px: number) => Math.round(((px * fontSize) / 16) * 10) / 10;
  return {
    hgap: em(interpolate(control.hspace, 4, 6, 24)),
    vgap: em(interpolate(control.vspace, 1, 2, 12)),
    ...control.overrides,
  };
}

/** The step a value shows as: the nearest one, so values saved off the steps still light one. */
export function nearestStep(steps: readonly number[], value: number): number | undefined {
  return steps.reduce<number | undefined>(
    (best, step) =>
      best === undefined || Math.abs(step - value) < Math.abs(best - value) ? step : best,
    undefined,
  );
}

/**
 * One wheel axis for both gaps, from wide (-100) to tall (100). 0 is the default spacing.
 * Toward wide only the horizontal gap grows; toward tall the horizontal gap closes while the
 * vertical one opens, so each end leans the map one way.
 */
export const ASPECT_MIN = -100;
export const ASPECT_MAX = 100;

export function spacingForAspect(aspect: number): Pick<SpacingControl, 'hspace' | 'vspace'> {
  const value = Math.min(ASPECT_MAX, Math.max(ASPECT_MIN, aspect));
  const base = DEFAULT_SPACING.hspace;
  if (value <= 0) return { hspace: base + ((100 - base) * -value) / 100, vspace: 0 };
  return { hspace: base * (1 - value / 100), vspace: value };
}

/** The point of the axis nearest to a gap pair, so a map saved with any pair still has one. */
export function aspectOf({ hspace, vspace }: Pick<SpacingControl, 'hspace' | 'vspace'>): number {
  let best = 0;
  let distance = Number.POSITIVE_INFINITY;
  for (let aspect = ASPECT_MIN; aspect <= ASPECT_MAX; aspect++) {
    const point = spacingForAspect(aspect);
    const next = (point.hspace - hspace) ** 2 + (point.vspace - vspace) ** 2;
    if (next < distance) {
      distance = next;
      best = aspect;
    }
  }
  return best;
}
