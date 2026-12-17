import type { MindMapNode, NodeId } from '../../core/document';
import type { PositionedNode } from '../../layout/types';

export type ArrowKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';

export type NavigationResult = { select: NodeId } | { unfold: NodeId } | undefined;

const centerY = (node: PositionedNode) => node.y + node.height / 2;

/**
 * Picks the target of an arrow key from the laid-out map.
 * - ←/→ go toward the parent or the children depending on the node's side.
 *   From the root, → enters the right side and ← the left side.
 *   A folded node opens first; the next press enters it.
 *   Entering children picks the child drawn closest to the node's height.
 * - ↑/↓ go to the nearest visible node above/below at the same depth on the same side,
 *   so they step through siblings and continue into the cousins of the next branch.
 */
export function visualTarget(
  key: ArrowKey,
  node: MindMapNode,
  parent: MindMapNode | null,
  positions: ReadonlyMap<NodeId, PositionedNode>,
): NavigationResult {
  const here = positions.get(node.id);
  if (!here) return undefined;
  if (key === 'ArrowUp' || key === 'ArrowDown') {
    const sign = key === 'ArrowUp' ? -1 : 1;
    let best: PositionedNode | undefined;
    for (const other of positions.values()) {
      if (other.id === node.id || other.depth !== here.depth || other.side !== here.side) continue;
      const distance = (centerY(other) - centerY(here)) * sign;
      if (distance > 0 && (!best || distance < (centerY(best) - centerY(here)) * sign))
        best = other;
    }
    return best && { select: best.id };
  }
  const toward = key === 'ArrowRight' ? 'right' : 'left';
  if (!parent) return enterChildren(node, toward, here, positions);
  if (here.side !== toward) return { select: parent.id };
  return enterChildren(node, toward, here, positions);
}

function enterChildren(
  node: MindMapNode,
  side: 'left' | 'right',
  here: PositionedNode,
  positions: ReadonlyMap<NodeId, PositionedNode>,
): NavigationResult {
  if (node.fold && node.children.length) return { unfold: node.id };
  let best: PositionedNode | undefined;
  for (const child of node.children) {
    const placed = positions.get(child.id);
    if (!placed || placed.side !== side) continue;
    if (
      !best ||
      Math.abs(centerY(placed) - centerY(here)) < Math.abs(centerY(best) - centerY(here))
    )
      best = placed;
  }
  return best && { select: best.id };
}
