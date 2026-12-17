import { useMemo, useState } from 'react';
import { DEFAULT_SPACING } from '../../layout/spacing';
import type { RenderProfile } from '../../render/profile';
import { resolveLayoutOptions } from '../../render/resolve';
import { controlsOf, settingsOf } from '../file-session';
import { useWheelAdjust } from './use-wheel-adjust';
import type { EditorState } from '../state';

/**
 * The map's look that the file keeps: its gaps and wrap width, the layout options they
 * make with the profile, and Shift+wheel / Alt+wheel turning them with the value on screen.
 */
export function useLook(profile: RenderProfile, state: EditorState) {
  const [spacing, setSpacing] = useState(DEFAULT_SPACING);
  // The wrap width the wheel chose; null follows the profile's default.
  const [wrapEm, setWrapEm] = useState<number | null>(null);
  const [defaultWrapEm, setDefaultWrapEm] = useState(profile.typography.wrapEm);
  if (defaultWrapEm !== profile.typography.wrapEm) {
    // A new default from the host replaces the wheel's choice.
    setDefaultWrapEm(profile.typography.wrapEm);
    setWrapEm(null);
  }
  // Each opened map brings its own gaps and wrap width, applied in the same render as its tree.
  // Starts from the blank session's 0, so a file the host mounts with is applied on first render.
  const [fileRevision, setFileRevision] = useState(0);
  if (fileRevision !== state.file.revision) {
    const controls = controlsOf(state.file.settings);
    setFileRevision(state.file.revision);
    setSpacing(controls.spacing);
    setWrapEm(controls.wrapEm);
  }
  /** What a save writes for the look: only what differs from the defaults. */
  const fileSettings = settingsOf(spacing, wrapEm, profile.typography.wrapEm);
  // The profile's text and density axes (and underline anchors) take part in the layout.
  const options = useMemo(
    () => resolveLayoutOptions(profile, spacing, wrapEm ?? undefined),
    [profile, spacing, wrapEm],
  );

  const { wheelAdjust, adjusting } = useWheelAdjust({
    spacing,
    setSpacing,
    wrapEm: options.wrapEm,
    setWrapEm,
  });

  /** Back to the default gaps and wrap width. */
  function reset() {
    setSpacing(DEFAULT_SPACING);
    setWrapEm(null);
  }

  return { spacing, wrapEm, options, fileSettings, wheelAdjust, adjusting, reset };
}
