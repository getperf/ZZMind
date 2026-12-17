import { findNode, type MindMapNode, type NodeId, type Side } from '../../core/document';
import type { PositionedNode, Rect } from '../../layout/types';

export interface DragSession {
  sourceId: NodeId;
  pointerId: number;
  startX: number;
  startY: number;
  moved: boolean;
}

export function startDrag(sourceId: NodeId, pointerId: number, x: number, y: number): DragSession {
  return { sourceId, pointerId, startX: x, startY: y, moved: false };
}

/** How far (px) a press must move to count as a drag or a pan rather than a click. */
export const DRAG_SLOP = 6;

export function updateDrag(session: DragSession, x: number, y: number): DragSession {
  return {
    ...session,
    moved: session.moved || Math.hypot(x - session.startX, y - session.startY) > DRAG_SLOP,
  };
}

export type DropPlacement = 'before' | 'after' | 'child';

/** Where a drop would put the dragged branch; `parentId`/`index`/`side` feed the move command. */
export interface DropTarget {
  /** Node under the pointer the placement is relative to. */
  targetId: NodeId;
  placement: DropPlacement;
  parentId: NodeId;
  /** Position in the parent's children before the dragged node is taken out. */
  index: number;
  side?: Side;
}

/** Share of a node's height, at each end, that drops before or after it instead of into it. */
const SIBLING_BAND = 0.25;
/** Minimum on-screen height (px) of each sibling band, so small zoom levels keep them usable. */
const MIN_BAND_PX = 6;
/** How far (on-screen px) above the first or below the last child a parent's zone still reaches. */
const REACH_PX = 16;
/** Width (map units) of the zone beside a node without shown children: dropping there adds one. */
const LEAF_ZONE = 80;

/**
 * Resolve a drop from the pointer in map coordinates. Hit testing uses the layout rather than the
 * DOM, in two steps:
 * 1. Over a node: its top/bottom bands mean before/after it and the middle means "into it" (at
 *    the end of its children). The root only takes children, on the side of the pointer.
 * 2. Elsewhere: the zone beside a parent, from its edge to the outer edge of its child column,
 *    picks the parent, and the pointer's height among the children picks the position. Gaps
 *    between siblings, however wide, and the space between a parent and its children all land
 *    somewhere. Beside a node without shown children, the zone adds a child.
 * Returns null over the dragged branch, outside every zone, or when the drop would change nothing.
 */
export function resolveDrop(
  root: MindMapNode,
  nodes: readonly PositionedNode[],
  sourceId: NodeId,
  point: { x: number; y: number },
  scale: number,
): DropTarget | null {
  const source = findNode(root, sourceId);
  if (!source?.parent) return null;
  const dragged = branchIds(nodes, sourceId);
  const over = nodes.find(
    (node) =>
      !dragged.has(node.id) &&
      point.x >= node.x &&
      point.x <= node.x + node.width &&
      point.y >= node.y &&
      point.y <= node.y + node.height,
  );
  const drop = over
    ? dropOnNode(root, over, point, scale)
    : dropInZone(root, nodes, dragged, point, scale);
  if (!drop) return null;
  const parent = findNode(root, drop.parentId)?.node;
  if (!parent) return null;
  drop.index = Math.min(drop.index, parent.children.length);
  return changesSomething(source.node, source.parent, parent, drop) ? drop : null;
}

function dropOnNode(
  root: MindMapNode,
  box: PositionedNode,
  point: { x: number; y: number },
  scale: number,
): DropTarget | null {
  const target = findNode(root, box.id);
  if (!target) return null;
  if (!target.parent) {
    const side: Side = point.x < box.x + box.width / 2 ? 'left' : 'right';
    return { targetId: box.id, placement: 'child', parentId: box.id, index: Infinity, side };
  }
  const band = Math.min(box.height / 2, Math.max(box.height * SIBLING_BAND, MIN_BAND_PX / scale));
  const placement: DropPlacement =
    point.y < box.y + band ? 'before' : point.y > box.y + box.height - band ? 'after' : 'child';
  if (placement === 'child')
    return { targetId: box.id, placement, parentId: box.id, index: Infinity };
  const siblings = target.parent.children;
  const at = siblings.indexOf(target.node);
  // "After a node" and "before the next one" are the same gap. Report it as "before the next
  // sibling on the same side", so the gap has one slot whichever way it is reached.
  const next =
    placement === 'after'
      ? siblings
          .slice(at + 1)
          .find((sibling) => target.parent !== root || sibling.side === target.node.side)
      : undefined;
  const drop: DropTarget = next
    ? {
        targetId: next.id,
        placement: 'before',
        parentId: target.parent.id,
        index: siblings.indexOf(next),
      }
    : {
        targetId: box.id,
        placement,
        parentId: target.parent.id,
        index: at + (placement === 'after' ? 1 : 0),
      };
  if (target.parent === root) drop.side = target.node.side ?? 'right';
  return drop;
}

function dropInZone(
  root: MindMapNode,
  nodes: readonly PositionedNode[],
  dragged: ReadonlySet<NodeId>,
  point: { x: number; y: number },
  scale: number,
): DropTarget | null {
  const reach = REACH_PX / scale;
  const children = shownChildren(nodes, dragged);
  let best: { parent: PositionedNode; side: Side; kids: PositionedNode[] } | undefined;
  let bestDistance = Infinity;
  let bestOffset = Infinity;
  for (const parent of nodes) {
    if (dragged.has(parent.id)) continue;
    const sides: Side[] = parent.depth === 0 ? ['left', 'right'] : [parent.side];
    for (const side of sides) {
      const kids = (children.get(parent.id) ?? []).filter((kid) => kid.side === side);
      const edge = side === 'left' ? parent.x : parent.x + parent.width;
      const width = kids.length
        ? side === 'left'
          ? edge - Math.min(...kids.map((kid) => kid.x))
          : Math.max(...kids.map((kid) => kid.x + kid.width)) - edge
        : LEAF_ZONE;
      const pad = kids.length ? 0 : reach;
      const top = Math.min(parent.y - pad, ...kids.map((kid) => kid.y - reach));
      const bottom = Math.max(
        parent.y + parent.height + pad,
        ...kids.map((kid) => kid.y + kid.height + reach),
      );
      const distance = side === 'left' ? edge - point.x : point.x - edge;
      if (distance < 0 || distance > width || point.y < top || point.y > bottom) continue;
      // Nested zones overlap where a short node sits in a wider column: the parent whose edge
      // is closest to the pointer wins, so the space right of a node always means "into it".
      const offset = Math.abs(point.y - (parent.y + parent.height / 2));
      if (distance < bestDistance || (distance === bestDistance && offset < bestOffset)) {
        best = { parent, side, kids };
        bestDistance = distance;
        bestOffset = offset;
      }
    }
  }
  if (!best) return null;
  const { parent, side, kids } = best;
  const model = findNode(root, parent.id)?.node;
  if (!model) return null;
  const onSide = parent.depth === 0 ? { side } : {};
  if (!kids.length)
    return {
      targetId: parent.id,
      placement: 'child',
      parentId: parent.id,
      index: Infinity,
      ...onSide,
    };
  const indexOf = (id: NodeId) => model.children.findIndex((child) => child.id === id);
  const next = kids.find((kid) => point.y < kid.y + kid.height / 2);
  if (next)
    return {
      targetId: next.id,
      placement: 'before',
      parentId: parent.id,
      index: indexOf(next.id),
      ...onSide,
    };
  const last = kids[kids.length - 1]!;
  return {
    targetId: last.id,
    placement: 'after',
    parentId: parent.id,
    index: indexOf(last.id) + 1,
    ...onSide,
  };
}

/** Laid-out children outside the dragged branch, by parent, top to bottom. */
function shownChildren(
  nodes: readonly PositionedNode[],
  dragged: ReadonlySet<NodeId>,
): Map<NodeId, PositionedNode[]> {
  const children = new Map<NodeId, PositionedNode[]>();
  for (const node of nodes) {
    if (node.parentId === undefined || dragged.has(node.id)) continue;
    const list = children.get(node.parentId) ?? [];
    list.push(node);
    children.set(node.parentId, list);
  }
  for (const list of children.values()) list.sort((a, b) => a.y - b.y);
  return children;
}

/** Size (map units) of the placeholder that shows where the dragged branch would go. */
const SLOT = { width: 48, height: 10, gap: 4, indent: 24 };

/**
 * Placeholder box for a drop, in the child column of the new parent: between the two siblings
 * it goes between, just above the first or below the last, or beside a parent without shown
 * children. Its `side` and `depth` let it take a regular edge from the parent.
 */
export function dropSlot(
  drop: DropTarget,
  nodes: readonly PositionedNode[],
  sourceId: NodeId,
): (Rect & Pick<PositionedNode, 'side' | 'depth'>) | null {
  const parent = nodes.find((node) => node.id === drop.parentId);
  if (!parent) return null;
  const side: Side = drop.side ?? (parent.depth === 0 ? 'right' : parent.side);
  const kids = (shownChildren(nodes, branchIds(nodes, sourceId)).get(parent.id) ?? []).filter(
    (kid) => kid.side === side,
  );
  const at = kids.findIndex((kid) => kid.id === drop.targetId);
  const nextAt = at < 0 ? kids.length : drop.placement === 'before' ? at : at + 1;
  const prev = kids[nextAt - 1];
  const next = kids[nextAt];
  const { width, height, gap, indent } = SLOT;
  const y =
    prev && next
      ? (prev.y + prev.height + next.y - height) / 2
      : next
        ? next.y - gap - height
        : prev
          ? prev.y + prev.height + gap
          : parent.y + (parent.height - height) / 2;
  const x =
    side === 'left'
      ? (kids.length ? Math.max(...kids.map((kid) => kid.x + kid.width)) : parent.x - indent) -
        width
      : kids.length
        ? Math.min(...kids.map((kid) => kid.x))
        : parent.x + parent.width + indent;
  return { x, y, width, height, side, depth: parent.depth + 1 };
}

function changesSomething(
  node: MindMapNode,
  from: MindMapNode,
  to: MindMapNode,
  drop: DropTarget,
): boolean {
  if (from !== to) return true;
  // Into its own parent: only a side change counts; the order is changed with the bands.
  if (drop.placement === 'child') return drop.side !== undefined && drop.side !== node.side;
  const at = from.children.indexOf(node);
  const index = drop.index > at ? drop.index - 1 : drop.index;
  return index !== at || (drop.side !== undefined && drop.side !== node.side);
}

/** IDs of a node and its laid-out descendants (layout lists parents before children). */
function branchIds(nodes: readonly PositionedNode[], id: NodeId): Set<NodeId> {
  const ids = new Set([id]);
  for (const node of nodes)
    if (node.parentId !== undefined && ids.has(node.parentId)) ids.add(node.id);
  return ids;
}
