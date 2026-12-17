import type { Side } from '../core/document';

export interface BlockInput {
  id: string;
  side: Side;
  width: number;
  height: number;
  children: BlockInput[];
}

export interface BlockPlaced {
  id: string;
  parentId?: string;
  x: number;
  y: number;
}

/**
 * XMind-style layout: every subtree owns a horizontal band as tall as its whole bounding box, and
 * sibling bands are stacked without interleaving. A short branch never slides up beside a deep
 * neighbour, so the outline of each branch stays readable at the cost of some empty space.
 * `gapX` / `gapY` are the full distances between nodes.
 */
export function blockLayout(root: BlockInput, gapX: number, gapY: number): BlockPlaced[] {
  const placed: BlockPlaced[] = [];
  const span = new Map<string, number>();

  const stackHeight = (list: BlockInput[]) =>
    list.reduce((sum, child, index) => sum + bandOf(child) + (index ? gapY : 0), 0);
  function bandOf(node: BlockInput): number {
    const known = span.get(node.id);
    if (known !== undefined) return known;
    const band = Math.max(node.height, stackHeight(node.children));
    span.set(node.id, band);
    return band;
  }

  /** Places `list` as a stack centered on `centerY`, beside a parent spanning parentX..parentRight. */
  function stack(
    list: BlockInput[],
    parentId: string,
    side: Side,
    parentX: number,
    parentRight: number,
    centerY: number,
  ) {
    let top = centerY - stackHeight(list) / 2;
    for (const child of list) {
      const band = bandOf(child);
      const x = side === 'left' ? parentX - gapX - child.width : parentRight + gapX;
      place(child, parentId, side, x, top + band / 2);
      top += band + gapY;
    }
  }

  function place(node: BlockInput, parentId: string, side: Side, x: number, centerY: number) {
    placed.push({ id: node.id, parentId, x, y: centerY - node.height / 2 });
    stack(node.children, node.id, side, x, x + node.width, centerY);
  }

  // Emit in document order (depth first), as AntV does, so DOM order follows the outline.
  placed.push({ id: root.id, x: 0, y: 0 });
  const top = new Map<Side, number>();
  for (const side of ['right', 'left'] as const)
    top.set(side, root.height / 2 - stackHeight(root.children.filter((c) => c.side === side)) / 2);
  for (const child of root.children) {
    const band = bandOf(child);
    const y = top.get(child.side) ?? 0;
    const x = child.side === 'left' ? -gapX - child.width : root.width + gapX;
    place(child, root.id, child.side, x, y + band / 2);
    top.set(child.side, y + band + gapY);
  }
  return placed;
}
