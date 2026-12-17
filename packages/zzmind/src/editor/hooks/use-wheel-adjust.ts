import { useEffect, useRef, useState, type RefObject } from 'react';
import type { WheelAdjust } from '../../camera/wheel';
import { turnAdjust, type Adjusting } from '../../layout/look-adjust';
import { aspectOf, spacingForAspect, type SpacingControl } from '../../layout/spacing';
import { HUD_TIME } from '../components/AdjustHud';

interface Options {
  spacing: SpacingControl;
  setSpacing: (update: (current: SpacingControl) => SpacingControl) => void;
  /** The wrap width in effect (the default when none was chosen). */
  wrapEm: number;
  setWrapEm: (wrapEm: number) => void;
}

/**
 * Shift+wheel (wrap) and Alt+wheel (aspect) on a map's own gaps and wrap width, shared by the
 * editor and the viewer: the handler the camera calls, and the value to show while it turns.
 */
export function useWheelAdjust({ spacing, setSpacing, wrapEm, setWrapEm }: Options): {
  wheelAdjust: RefObject<WheelAdjust | null>;
  adjusting: Adjusting | null;
} {
  const [adjusting, setAdjusting] = useState<Adjusting | null>(null);
  const hudTimer = useRef<number>(undefined);
  /** The wheel's running value, finer than the steps it is rounded to, while it turns. */
  const turning = useRef<Adjusting | null>(null);
  useEffect(() => () => window.clearTimeout(hudTimer.current), []);

  // Read by the camera when the wheel turns, so it always sees the current gaps and wrap.
  const wheelAdjust = useRef<WheelAdjust | null>(null);
  wheelAdjust.current = (kind, delta) => {
    const last = turning.current;
    const start: Adjusting =
      last?.kind === kind
        ? last
        : kind === 'aspect'
          ? { kind, value: aspectOf(spacing) }
          : { kind, value: wrapEm };
    const { running, shown } = turnAdjust(start, delta);
    turning.current = running;
    if (shown.kind === 'aspect') {
      const next = spacingForAspect(shown.value);
      if (next.hspace !== spacing.hspace || next.vspace !== spacing.vspace)
        setSpacing((current) => ({ ...current, ...next }));
    } else if (shown.value !== wrapEm) setWrapEm(shown.value);
    setAdjusting(shown);
    window.clearTimeout(hudTimer.current);
    hudTimer.current = window.setTimeout(() => {
      turning.current = null;
      setAdjusting(null);
    }, HUD_TIME);
  };
  return { wheelAdjust, adjusting };
}
