import { spacingOptions, type SpacingControl } from '../layout/spacing';
import type { LayoutOptions } from '../layout/types';
import type { RenderProfile } from './profile';

const LEVEL_SCALE = [1.25, 1.1, 1];
const UNDERLINE_PAD = 3;

/**
 * Combine the profile (the defaults) with the toolbar's spacing slider and wrap width into
 * numeric layout options.
 */
export function resolveLayoutOptions(
  profile: RenderProfile,
  spacing: SpacingControl,
  wrapEm = profile.typography.wrapEm,
): LayoutOptions {
  const { typography, density, connector } = profile;
  const gaps = spacingOptions(spacing, typography.fontSize);
  const underline = connector.anchor === 'underline';
  return {
    algorithm: profile.algorithm,
    fontSizes: typography.levelScale
      ? LEVEL_SCALE.map((scale) => Math.round(typography.fontSize * scale))
      : [typography.fontSize],
    wrapEm,
    wrap: typography.wrap,
    hgap: gaps.hgap + density.hgapExtra,
    vgap: gaps.vgap + density.vgapExtra,
    align: underline ? 'bottom' : 'center',
    padBottom: underline ? UNDERLINE_PAD : 0,
    boldHighlight: profile.emphasis.bold,
    fontFamily: typography.fontFamily,
  };
}
