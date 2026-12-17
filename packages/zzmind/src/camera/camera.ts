import type { MindMapNode } from '../core/document';
import type { PositionedNode, Rect } from '../layout/types';

export interface Camera {
  x: number;
  y: number;
  scale: number;
}
export interface Size {
  width: number;
  height: number;
}
export const INITIAL_CAMERA: Camera = { x: 0, y: 0, scale: 1 };
const MIN_SCALE = 0.08;
const MAX_SCALE = 3;

/**
 * On-screen size of body text (the smallest font of the fitted nodes) that fit commands keep to.
 * `max`: a fit never enlarges text past it, since huge text is hard to read and edit in place.
 * `min`: fitting a branch keeps its text readable even when the branch then overflows the view.
 * The overview (全体表示) applies only `max`; it must show the whole map.
 */
const FIT_TEXT_PX = { min: 12, max: 20 };

/**
 * Z pressed again in a row zooms out by steps: the branch with body text kept at 12px, then
 * at 8px (small, but still drawn as text), then the whole map; one more Z starts over. A step
 * that would not show at least `WIDER_BY` more (a small branch) is skipped.
 */
export type BranchFitStep = 0 | 1 | 2;
export const BRANCH_FIT_TEXT_MIN: Record<Exclude<BranchFitStep, 2>, number> = { 0: 12, 1: 8 };
const WIDER_BY = 0.85;
/**
 * Fits never zoom past 100% either, so a map or branch of a few nodes keeps its laid-out size
 * instead of filling the view. `FIT_TEXT_PX.min` still wins: text
 * set below 12px is enlarged to stay readable.
 */
const FIT_MAX_SCALE = 1;

export interface FitLimits {
  minScale?: number;
  maxScale?: number;
  /** When the bounds overflow at `minScale`: which horizontal edge stays in view. */
  keep?: 'left' | 'right';
  /** When the bounds overflow vertically: the world y to center on (default: their middle). */
  centerY?: number;
}

/**
 * Scale range that keeps body text between `FIT_TEXT_PX.min` and `.max` (see there), and the
 * scale at or below `FIT_MAX_SCALE`.
 */
function textScaleRange(
  nodes: readonly Pick<PositionedNode, 'fontSize'>[],
  text = FIT_TEXT_PX,
): { minScale: number; maxScale: number } {
  const body = Math.min(...nodes.map((node) => node.fontSize));
  if (!Number.isFinite(body) || body <= 0) return { minScale: MIN_SCALE, maxScale: FIT_MAX_SCALE };
  return {
    minScale: Math.min(MAX_SCALE, text.min / body),
    maxScale: Math.max(MIN_SCALE, Math.min(FIT_MAX_SCALE, text.max / body)),
  };
}

const FIT_MARGIN = 24;
/**
 * Bottom strip of the viewport under the file name and node count (`.map-info`: 10px off the
 * edge, one 11px line on a near-opaque white band). Fits and reveals keep content above it.
 */
const INFO_BAND = 28;
const FIT_MARGIN_BOTTOM = INFO_BAND + 12;
const REVEAL_MARGIN = 20;
const REVEAL_MARGIN_BOTTOM = INFO_BAND + 8;

export function fitCamera(bounds: Rect, viewport: Size, limits: FitLimits = {}): Camera {
  const fitted = Math.min(
    Math.max(1, viewport.width - 2 * FIT_MARGIN) / bounds.width,
    Math.max(1, viewport.height - FIT_MARGIN - FIT_MARGIN_BOTTOM) / bounds.height,
  );
  const scale = Math.max(
    0.001,
    Math.max(limits.minScale ?? 0, Math.min(fitted, limits.maxScale ?? 2)),
  );
  // Centered on each axis that fits. Overflowing across, the edge nearest the root stays, so
  // reading starts where the branch starts; overflowing vertically, `centerY` is centered.
  // Vertically, the middle is that of the area above the info band.
  const usableHeight = viewport.height - FIT_MARGIN - FIT_MARGIN_BOTTOM;
  const middle = FIT_MARGIN + Math.max(0, usableHeight) / 2;
  const centerX = viewport.width / 2 - (bounds.x + bounds.width / 2) * scale;
  const middleY = middle - (bounds.y + bounds.height / 2) * scale;
  const overflowX = bounds.width * scale > viewport.width - 2 * FIT_MARGIN;
  const overflowY = bounds.height * scale > usableHeight;
  const x = !overflowX
    ? centerX
    : limits.keep === 'right'
      ? viewport.width - FIT_MARGIN - (bounds.x + bounds.width) * scale
      : FIT_MARGIN - bounds.x * scale;
  const y = overflowY && limits.centerY !== undefined ? middle - limits.centerY * scale : middleY;
  return { x, y, scale };
}

/** A node and its laid-out descendants (folded children are not in the layout). */
function branchNodes(nodes: PositionedNode[], id: string): PositionedNode[] {
  const ids = new Set([id]);
  // Layout order lists parents before children, so one pass collects the whole branch.
  return nodes.filter((node) => {
    const inside = ids.has(node.id) || (node.parentId !== undefined && ids.has(node.parentId));
    if (inside) ids.add(node.id);
    return inside;
  });
}

function nodesBounds(nodes: readonly Rect[]): Rect | null {
  if (!nodes.length) return null;
  const left = Math.min(...nodes.map((node) => node.x));
  const top = Math.min(...nodes.map((node) => node.y));
  const right = Math.max(...nodes.map((node) => node.x + node.width));
  const bottom = Math.max(...nodes.map((node) => node.y + node.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Bounds of a node and its laid-out descendants (folded children are not in the layout). */
export function branchBounds(nodes: PositionedNode[], id: string): Rect | null {
  return nodesBounds(branchNodes(nodes, id));
}

/** Camera for the whole map: everything in view, body text no larger than `FIT_TEXT_PX.max`. */
export function fitOverview(nodes: PositionedNode[], bounds: Rect, viewport: Size): Camera {
  return fitCamera(bounds, viewport, { maxScale: textScaleRange(nodes).maxScale });
}

/**
 * Camera for a node and its visible descendants, with body text kept within `FIT_TEXT_PX`.
 * A branch too large to fit readably is centered vertically on the selected node, which sits
 * at the middle of its children, and keeps its root-side edge in view. Later view commands fit through here too.
 */
export function fitBranchCamera(
  nodes: PositionedNode[],
  id: string,
  viewport: Size,
  /** Body text never smaller than this on screen (the steps of Z, `BRANCH_FIT_TEXT_MIN`). */
  textMin = FIT_TEXT_PX.min,
): Camera | null {
  const branch = branchNodes(nodes, id);
  const bounds = nodesBounds(branch);
  if (!bounds) return null;
  const head = branch[0];
  // The root's branch spreads both ways; keep its left edge like any right-side branch.
  const keep = head && head.depth > 0 && head.side === 'left' ? 'right' : 'left';
  const camera = fitCamera(bounds, viewport, {
    ...textScaleRange(branch, { ...FIT_TEXT_PX, min: textMin }),
    keep,
    ...(head ? { centerY: head.y + head.height / 2 } : {}),
  });
  return revealNode(camera, head, viewport);
}

/** The camera of one step of Z (see `BranchFitStep`): the last step is the overview. */
export function branchFitStepCamera(
  step: BranchFitStep,
  nodes: PositionedNode[],
  bounds: Rect,
  id: string,
  viewport: Size,
): Camera | null {
  return step === 2
    ? fitOverview(nodes, bounds, viewport)
    : fitBranchCamera(nodes, id, viewport, BRANCH_FIT_TEXT_MIN[step]);
}

/**
 * The step the next Z goes to: after `current` (null: the first Z, or Z after anything else),
 * the next one that shows at least `WIDER_BY` more than the step before it; after the last,
 * back to the first. Steps that show no more are skipped, so a small branch goes from the
 * first step straight to the overview, and the root's branch may be the overview at once.
 */
export function nextBranchFitStep(
  current: BranchFitStep | null,
  cameraOf: (step: BranchFitStep) => Camera | null,
): BranchFitStep | null {
  const kept: BranchFitStep[] = [];
  let last: Camera | null = null;
  for (const step of [0, 1, 2] as const) {
    const camera = cameraOf(step);
    if (!camera) continue;
    if (last && camera.scale > last.scale * WIDER_BY) continue;
    kept.push(step);
    last = camera;
  }
  if (!kept.length) return null;
  if (current === null) return kept[0]!;
  return kept.find((step) => step > current) ?? kept[0]!;
}

/**
 * After nodes are added, removed or moved: the same zoom with the whole map centered, as long
 * as the whole map was in view before and still fits at this zoom.
 * Null otherwise, so the caller keeps its anchor node in place as before. Never zooms.
 */
export function followStructure(
  camera: Camera,
  before: Rect,
  after: Rect,
  viewport: Size,
): Camera | null {
  const { scale } = camera;
  const left = camera.x + before.x * scale;
  const top = camera.y + before.y * scale;
  const shown =
    left >= -0.5 &&
    top >= -0.5 &&
    left + before.width * scale <= viewport.width + 0.5 &&
    top + before.height * scale <= viewport.height + 0.5;
  const fits =
    after.width * scale <= viewport.width - 2 * FIT_MARGIN &&
    after.height * scale <= viewport.height - FIT_MARGIN - FIT_MARGIN_BOTTOM;
  return shown && fits ? fitCamera(after, viewport, { minScale: scale, maxScale: scale }) : null;
}

/**
 * Which node hangs from which, folded children included, as one string: it changes when nodes
 * are added, removed or moved, but not when text changes or a branch folds.
 */
export function structureKey(root: MindMapNode): string {
  const parts: string[] = [];
  const walk = (node: MindMapNode) => {
    for (const child of node.children) {
      parts.push(`${child.id}<${node.id}`);
      walk(child);
    }
  };
  walk(root);
  return parts.join(' ');
}

export function zoomCamera(
  camera: Camera,
  factor: number,
  point: { x: number; y: number },
): Camera {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, camera.scale * factor));
  const ratio = scale / camera.scale;
  return {
    x: point.x - (point.x - camera.x) * ratio,
    y: point.y - (point.y - camera.y) * ratio,
    scale,
  };
}

export function revealNode(
  camera: Camera,
  node: PositionedNode | undefined,
  viewport: Size,
): Camera {
  if (!node) return camera;
  let { x, y } = camera;
  const left = x + node.x * camera.scale,
    top = y + node.y * camera.scale;
  const right = left + node.width * camera.scale,
    bottom = top + node.height * camera.scale;
  if (left < REVEAL_MARGIN) x += REVEAL_MARGIN - left;
  else if (right > viewport.width - REVEAL_MARGIN) x -= right - viewport.width + REVEAL_MARGIN;
  if (top < REVEAL_MARGIN) y += REVEAL_MARGIN - top;
  else if (bottom > viewport.height - REVEAL_MARGIN_BOTTOM)
    y -= bottom - viewport.height + REVEAL_MARGIN_BOTTOM;
  return { ...camera, x, y };
}

/**
 * A node found by search: brought into view, and zoomed in to `targetScale` around it when
 * the scale is below `minScale` (its text would be grey bars). Otherwise the zoom is kept.
 */
export function showNode(
  camera: Camera,
  node: PositionedNode | undefined,
  viewport: Size,
  minScale: number,
  targetScale: number,
): Camera {
  if (!node) return camera;
  if (camera.scale >= minScale) return revealNode(camera, node, viewport);
  const scale = targetScale;
  return {
    x: viewport.width / 2 - (node.x + node.width / 2) * scale,
    y: viewport.height / 2 - (node.y + node.height / 2) * scale,
    scale,
  };
}

/**
 * The x a node keeps on screen when its width changes: the edge it hangs from. A left-side node
 * grows leftward from its right edge (the side of its parent and of its right-aligned text);
 * other nodes, the center included, grow rightward from their left edge.
 */
const anchorX = (node: PositionedNode): number =>
  node.side === 'left' ? node.x + node.width : node.x;

export function preserveAnchor(
  camera: Camera,
  before: PositionedNode | undefined,
  after: PositionedNode | undefined,
): Camera {
  if (!before || !after) return camera;
  return {
    ...camera,
    x: camera.x + (anchorX(before) - anchorX(after)) * camera.scale,
    y: camera.y + (before.y - after.y) * camera.scale,
  };
}
