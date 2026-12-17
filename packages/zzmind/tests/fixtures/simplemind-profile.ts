import type { RenderProfile } from '../../src/render/profile';
import { XMIND8_PROFILE } from '../../src/render/profile';

/**
 * A SimpleMind-like look, kept for the tests of the layout
 * and connector paths it takes (centered nodes, middle anchors, curves). The product draws only
 * `DEFAULT_PROFILE`.
 */
export const SIMPLEMIND_PROFILE: RenderProfile = {
  id: 'simplemind',
  label: 'SimpleMind風',
  algorithm: 'compactBox',
  connector: { anchor: 'middle', edge: 'curve', leftText: 'start' },
  typography: { ...XMIND8_PROFILE.typography, fontSize: 16, levelScale: false, wrap: 'greedy' },
  density: { hgapExtra: 0, vgapExtra: 0 },
  camera: XMIND8_PROFILE.camera,
  emphasis: XMIND8_PROFILE.emphasis,
};
