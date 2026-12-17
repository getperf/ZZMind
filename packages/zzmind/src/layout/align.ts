import type { PositionedNode } from './types';

/**
 * AntV centers a parent on its children. With underline anchors a single child of a different
 * height then meets its parent with a small step, so align their bottoms instead. The upper one
 * moves down (a parent alone, or a child with its subtree); the lower one moves up only when the
 * first choice would overlap another node. When both overlap, the step is kept.
 */
export function alignSingleChildBottoms(nodes: PositionedNode[], gapX: number, gapY: number) {
  const children = new Map<string, PositionedNode[]>();
  for (const node of nodes) {
    if (node.parentId === undefined) continue;
    const siblings = children.get(node.parentId) ?? [];
    siblings.push(node);
    children.set(node.parentId, siblings);
  }
  const subtree = (node: PositionedNode): PositionedNode[] => [
    node,
    ...(children.get(node.id) ?? []).flatMap(subtree),
  ];
  const overlaps = (moved: PositionedNode[], dy: number) => {
    const set = new Set(moved);
    return moved.some((a) =>
      nodes.some(
        (b) =>
          !set.has(b) &&
          a.x < b.x + b.width + gapX - 0.5 &&
          b.x < a.x + a.width + gapX - 0.5 &&
          a.y + dy < b.y + b.height + gapY - 0.5 &&
          b.y < a.y + dy + a.height + gapY - 0.5,
      ),
    );
  };
  const shift = (moved: PositionedNode[], dy: number) => {
    if (overlaps(moved, dy)) return false;
    moved.forEach((node) => (node.y += dy));
    return true;
  };

  // Post-order: a parent moves only after its own single-child chain below is settled.
  function visit(parent: PositionedNode) {
    const list = children.get(parent.id) ?? [];
    list.forEach(visit);
    const [child] = list;
    if (parent.depth === 0 || list.length !== 1 || !child) return;
    const dy = child.y + child.height - (parent.y + parent.height);
    if (Math.abs(dy) < 0.5) return;
    const moveParent = [[parent], dy] as const;
    const moveChild = [subtree(child), -dy] as const;
    for (const [moved, delta] of dy > 0 ? [moveParent, moveChild] : [moveChild, moveParent])
      if (shift([...moved], delta)) break;
  }
  const root = nodes.find((node) => node.parentId === undefined);
  if (root) visit(root);
}
