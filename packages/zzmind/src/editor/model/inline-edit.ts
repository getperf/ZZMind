import type { MindMapNode, NodeId } from '../../core/document';
import type { PositionedNode } from '../../layout/types';
import { FOLD_SLOT, type NodeChrome } from '../../render/connectors';
import type { Camera } from '../../camera/camera';

/** What to add after committing: Tab adds a child, Shift+Tab a sibling above. */
export type InlineNext = 'child' | 'sibling-before';

/** The node being edited inline and its uncommitted text. */
export interface InlineEdit {
  id: NodeId;
  draft: string;
  /** Added just before editing: cancelling removes it, committing joins the add's history. */
  fresh: boolean;
}

/** The tree with one node's text replaced, sharing every untouched branch. */
export function withText(node: MindMapNode, id: NodeId, text: string): MindMapNode {
  if (node.id === id) return node.text === text ? node : { ...node, text };
  let changed = false;
  const children = node.children.map((child) => {
    const next = withText(child, id, text);
    if (next !== child) changed = true;
    return next;
  });
  return changed ? { ...node, children } : node;
}

/** Screen box of the inline textarea, in px relative to the map viewport. */
export interface InlineBox {
  left: number;
  top: number;
  width: number;
  height: number;
  fontSize: number;
  lineHeight: number;
  align: 'left' | 'right';
}

/**
 * Smallest on-screen font size of the textarea. Below it, the textarea is drawn larger than the
 * node instead of zooming the map, so starting an edit never moves the camera.
 */
export const MIN_EDIT_PX = 14;

const NODE_PADDING = 8;
/** Room for rounding, so the textarea does not wrap a line the layout kept whole. */
const WRAP_SLACK = 2;

/**
 * Lays the textarea over the node's text block, starting at the text origin. The width follows
 * the laid-out lines, capped at the wrap width, so the browser wraps where `wrapText` does in
 * most cases. The font size is the on-screen size, at least `MIN_EDIT_PX`; width and line height
 * grow by the same ratio, so the lines stay those of the node. It is set directly rather than as
 * a CSS transform, so text stays sharp and the IME window sits at the caret.
 */
export function inlineBox(
  node: PositionedNode,
  chrome: Pick<NodeChrome, 'textX' | 'textAnchor'>,
  hasChildren: boolean,
  camera: Camera,
  wrapEm: number,
): InlineBox {
  const s = camera.scale;
  // Text scale of the textarea: the map's, or larger when the text would be too small to edit.
  const k = Math.max(s, MIN_EDIT_PX / node.fontSize);
  const textWidth = Math.min(
    node.width - NODE_PADDING - (hasChildren ? FOLD_SLOT : 0) + WRAP_SLACK,
    wrapEm * node.fontSize + WRAP_SLACK,
  );
  const originX = camera.x + (node.x + chrome.textX) * s;
  const width = textWidth * k;
  return {
    left: chrome.textAnchor === 'start' ? originX : originX - width,
    top: camera.y + (node.y + 2) * s,
    width,
    height: Math.max(1, node.lines.length) * node.lineHeight * k,
    fontSize: node.fontSize * k,
    lineHeight: node.lineHeight * k,
    align: chrome.textAnchor === 'start' ? 'left' : 'right',
  };
}
