import type { PositionedNode } from '../layout/types';
import type { CameraDetail } from './profile';

/**
 * Zooming never relayouts, so every node keeps room for all its lines. Text is therefore drawn
 * in full or not at all: cutting it to one line would only leave blank space and hide words.
 * `label`: the node's text is drawn by an overlay label instead (see `overlayLabels`).
 */
export type Detail = 'full' | 'greek' | 'label';

export interface OverlayLabel {
  id: string;
  text: string;
  /** Screen coordinates of the text origin (left or right end) and vertical center. */
  x: number;
  y: number;
  anchor: 'start' | 'end';
  /** Estimated on-screen extent of the text, for the selection frame drawn behind it. */
  left: number;
  width: number;
}

interface View {
  x: number;
  y: number;
  scale: number;
}

/** Text or bars by on-screen size. */
export function detailLevel(screenPx: number, camera: CameraDetail): Detail {
  return screenPx >= camera.textPx ? 'full' : 'greek';
}

/**
 * Per node: the root always keeps its text. It gets no overlay label (see `overlayLabels`), so
 * as bars it would leave the overview with no name at its center; its text shrinks within its
 * box instead.
 */
export function nodeDetail(
  node: Pick<PositionedNode, 'depth' | 'fontSize'>,
  scale: number,
  camera: CameraDetail,
): Detail {
  return node.depth === 0 ? 'full' : detailLevel(node.fontSize * scale, camera);
}

/** Width estimate in em; good enough for bars and label culling, which need no exact metrics. */
export function estimateEm(text: string): number {
  return [...text].reduce((sum, char) => sum + ((char.codePointAt(0) ?? 0) > 0xff ? 1 : 0.55), 0);
}

/** Where a node's own text starts, in node-local coordinates (see `nodeChrome`). */
export interface TextOrigin {
  x: number;
  anchor: 'start' | 'end';
}

/**
 * Readable labels for main branches (depth 1 to overlayDepth) once their own text turns into
 * grey bars. While text is drawn, a larger label next to smaller siblings made those parents
 * look oversized, so labels wait until the text is gone. With font sizes scaled by depth, deeper
 * text turns into bars first; labels therefore wait until no node of depth 1 to overlayDepth
 * draws its text, or a 9px child label would sit beside a smaller parent. The root is left out of
 * that wait: at 18px it stays above the bar threshold through a typical overview (about 6px at
 * 27%), which held every label back; its box keeps it reading as the center despite the size.
 * A label replaces the node's text in place (same origin and alignment, vertically centered on
 * the text block) at the on-screen size `overlayPx`, so it reads as the node's own text kept
 * legible rather than a separate caption. The root is left out: its box marks the center and its
 * label would hide the main branches. Shallower nodes win when labels overlap.
 */
export function overlayLabels(
  nodes: PositionedNode[],
  view: View,
  camera: CameraDetail,
  origin: (node: PositionedNode) => TextOrigin,
): OverlayLabel[] {
  const upper = nodes.filter((node) => node.depth <= camera.overlayDepth);
  const candidates = upper.filter((node) => node.depth > 0).sort((a, b) => a.depth - b.depth);
  if (candidates.some((node) => detailLevel(node.fontSize * view.scale, camera) === 'full'))
    return [];
  const accepted: (OverlayLabel & { right: number })[] = [];
  const height = camera.overlayPx * 1.3;
  for (const node of candidates) {
    const text = node.lines.join('');
    const { x: textX, anchor } = origin(node);
    const x = view.x + (node.x + textX) * view.scale;
    const width = estimateEm(text) * camera.overlayPx;
    const label = {
      id: node.id,
      text,
      x,
      y: view.y + (node.y + 2 + (node.lines.length * node.lineHeight) / 2) * view.scale,
      anchor,
      left: anchor === 'end' ? x - width : x,
      width,
      right: anchor === 'end' ? x : x + width,
    };
    const overlaps = accepted.some(
      (other) =>
        other.left < label.right + 4 &&
        label.left < other.right + 4 &&
        Math.abs(other.y - label.y) < height,
    );
    if (!overlaps) accepted.push(label);
  }
  return accepted.map(({ right: _right, ...label }) => label);
}
