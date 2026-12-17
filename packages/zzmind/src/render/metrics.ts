import type { LayoutResult, PositionedNode } from '../layout/types';

/** Density and shape figures of one layout, for comparing render settings. */
export interface LayoutMetrics {
  nodes: number;
  width: number;
  height: number;
  /** Bounds width / height. */
  aspect: number;
  /** Sum of node areas / bounds area. */
  fill: number;
  multiLineNodes: number;
  lines: number;
  /** Non-root parents with exactly one visible child. */
  singleChildPairs: number;
  /** Those pairs whose bottoms (underline positions) differ. */
  singleChildSteps: number;
}

const round = (value: number, digits: number) => Number(value.toFixed(digits));

export function measureLayout({ nodes, bounds }: LayoutResult): LayoutMetrics {
  const children = new Map<string, PositionedNode[]>();
  for (const node of nodes)
    if (node.parentId !== undefined)
      children.set(node.parentId, [...(children.get(node.parentId) ?? []), node]);
  const pairs = nodes.flatMap((parent) => {
    const list = children.get(parent.id) ?? [];
    const [child] = list;
    return parent.depth > 0 && list.length === 1 && child ? [[parent, child] as const] : [];
  });
  const area = bounds.width * bounds.height;
  return {
    nodes: nodes.length,
    width: Math.round(bounds.width),
    height: Math.round(bounds.height),
    aspect: round(bounds.width / Math.max(1, bounds.height), 2),
    fill: area ? round(nodes.reduce((sum, n) => sum + n.width * n.height, 0) / area, 3) : 0,
    multiLineNodes: nodes.filter((node) => node.lines.length > 1).length,
    lines: nodes.reduce((sum, node) => sum + Math.max(1, node.lines.length), 0),
    singleChildPairs: pairs.length,
    singleChildSteps: pairs.filter(
      ([parent, child]) => Math.abs(parent.y + parent.height - (child.y + child.height)) > 0.5,
    ).length,
  };
}
