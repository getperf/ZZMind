import type { NodeId, Side } from '../core/document';

/**
 * Width in px; `bold` for emphasized nodes drawn in bold, which run wider. `family` is a CSS
 * font-family list (the user's font); the default list when omitted.
 */
export type MeasureText = (
  text: string,
  fontSize: number,
  bold?: boolean,
  family?: string,
) => number;
/** `block` stacks whole subtree bands like XMind; the AntV ones pack subtrees by contour. */
export type LayoutAlgorithm = 'block' | 'compactBox' | 'mindmap';
export type WrapMode = 'greedy' | 'balanced';

export interface LayoutOptions {
  algorithm: LayoutAlgorithm;
  /** Font size per depth in px; the last entry applies to all deeper levels. */
  fontSizes: number[];
  /** Wrap width in em of each node's own font size, so line breaks survive size changes. */
  wrapEm: number;
  /** `balanced` keeps the greedy line count but evens out line lengths. */
  wrap: WrapMode;
  hgap: number;
  vgap: number;
  /** `bottom` aligns a single child's bottom with its parent's, for underline anchors. */
  align: 'center' | 'bottom';
  /** Extra node height under the text, e.g. room for an underline. */
  padBottom: number;
  /** Emphasized nodes are drawn in bold, so they are measured in bold. */
  boldHighlight?: boolean;
  /** CSS font-family list the text is measured and drawn in; the default list when omitted. */
  fontFamily?: string;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface PositionedNode extends Rect {
  id: NodeId;
  parentId?: NodeId;
  lines: string[];
  depth: number;
  side: Side;
  fontSize: number;
  lineHeight: number;
}
export interface LayoutResult {
  nodes: PositionedNode[];
  bounds: Rect;
}

export const DEFAULT_LAYOUT: LayoutOptions = {
  algorithm: 'compactBox',
  fontSizes: [16],
  wrapEm: 25,
  wrap: 'greedy',
  hgap: 6,
  vgap: 2,
  align: 'center',
  padBottom: 0,
};
/**
 * The map's default font: Meiryo, with Segoe UI for what it lacks. Every list names a Japanese
 * font, so kanji never fall to a Chinese face under `lang="en"`.
 */
export const DEFAULT_FONT_FAMILY = '"Meiryo", "Segoe UI", sans-serif';
export const textFont = (fontSize: number, bold = false, family = DEFAULT_FONT_FAMILY) =>
  `${bold ? 'bold ' : ''}${fontSize}px ${family}`;
/** 16px gives the original 19px line pitch. */
export const lineHeightFor = (fontSize: number) => Math.round(fontSize * 1.2);
