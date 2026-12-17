import { DEFAULT_FONT_FAMILY, type LayoutAlgorithm, type WrapMode } from '../layout/types';

/** Rendering choices that do not belong to the document or Undo history. */
export interface ConnectorStyle {
  /** Where an edge meets a node; `underline` also draws a line under each non-root node. */
  anchor: 'middle' | 'underline';
  /** `elbow` routes siblings through a shared vertical trunk. */
  edge: 'curve' | 'elbow';
  /** Text alignment of left-branch nodes; `end` keeps the text next to the parent. */
  leftText: 'start' | 'end';
}

/** Text axis: changing it relayouts. */
export interface Typography {
  /** Base font size in px. */
  fontSize: number;
  /** Larger root and main branches (1.25 / 1.1 / 1). */
  levelScale: boolean;
  /** Wrap width in em (characters of full-width text). */
  wrapEm: number;
  wrap: WrapMode;
  /** CSS font-family list for the map's text; the user's font replaces it. */
  fontFamily: string;
}

/** Extra px per side added to the slider's gaps; additive so the whole slider range stays live. */
export interface Density {
  hgapExtra: number;
  vgapExtra: number;
}

/** Camera axis: drawing detail by on-screen font size. Never relayouts. */
export interface CameraDetail {
  /** At or above this on-screen px all lines are drawn; below it, grey bars. */
  textPx: number;
  /** Nodes of depth 1 up to this get a label in place of their text once it turns into bars. */
  overlayDepth: number;
  /** On-screen px of those labels. */
  overlayPx: number;
}

/** Hues for emphasis: a pale tint for the background, a strong one for lines and text. */
export type EmphasisHue = 'yellow' | 'orange' | 'red' | 'blue' | 'green';

/**
 * How emphasized nodes look (the `hl` attribute). Each part can be turned on alone; bold
 * relayouts, since bold text is wider.
 */
export interface Emphasis {
  bold: boolean;
  /** Pale background in the hue. */
  fill: boolean;
  /** Thicker underline (a frame for middle anchors) in the hue. */
  line: boolean;
  /** Text in a dark shade of the hue. */
  text: boolean;
  hue: EmphasisHue;
}

export interface RenderProfile {
  id: string;
  label: string;
  algorithm: LayoutAlgorithm;
  connector: ConnectorStyle;
  typography: Typography;
  density: Density;
  camera: CameraDetail;
  emphasis: Emphasis;
}

// Depth 2 labels name the branch structure in the overview; depth 1 alone is often just two words.
// 6px turns main branches (20px at 18px) into bars by a ~95-node overview (27%), so labels show.
const CAMERA: CameraDetail = { textPx: 6, overlayDepth: 2, overlayPx: 9 };
// Every part on, in green. The colour is meant to
// become a user setting; the drop target is green too, but drawn with its own frame.
const EMPHASIS: Emphasis = { bold: true, fill: true, line: true, text: true, hue: 'green' };

export const XMIND8_PROFILE: RenderProfile = {
  id: 'xmind8',
  label: 'XMind8風',
  // Whole-subtree bands: packing a short branch beside a deep neighbour hides which is which.
  algorithm: 'block',
  connector: { anchor: 'underline', edge: 'elbow', leftText: 'end' },
  // Font size scales gaps and wrap width alike (both em), so it barely changes the overview; large reads best at 100%.
  typography: {
    fontSize: 18,
    levelScale: true,
    wrapEm: 25,
    wrap: 'balanced',
    fontFamily: DEFAULT_FONT_FAMILY,
  },
  // Room for the elbow trunk beside the fold button, and for the button below the underline.
  // 2px each reads tighter on small maps without the button crowding the sibling below.
  density: { hgapExtra: 2, vgapExtra: 2 },
  camera: CAMERA,
  emphasis: EMPHASIS,
};

/**
 * The map's font for the CSS that draws its text (`--mm-map-font`), so what is drawn is what
 * the layout measured.
 */
export const mapFontStyle = (profile: RenderProfile) =>
  ({ '--mm-map-font': profile.typography.fontFamily }) as Record<string, string>;

/** The product's look: the profile every map is drawn with. */
export const DEFAULT_PROFILE = XMIND8_PROFILE;
export const EMPHASIS_HUES: readonly EmphasisHue[] = ['yellow', 'orange', 'red', 'blue', 'green'];
