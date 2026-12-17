import type { PositionedNode } from '../layout/types';
import type { ConnectorStyle } from './profile';

type NodeBox = Pick<PositionedNode, 'x' | 'y' | 'width' | 'height' | 'side' | 'depth'>;

export interface Point {
  x: number;
  y: number;
}

/** Text origin, fold button and underline in node-local coordinates. */
export interface NodeChrome {
  textX: number;
  textAnchor: 'start' | 'end';
  fold: Point | null;
  underline: { x1: number; x2: number; y: number } | null;
}

export const FOLD_SLOT = 18;
const TEXT_PADDING = 4;
const FOLD_INSET = 9;
const ELBOW_RADIUS = 4;

/** The root keeps its box, so only descendants use the underline anchor. */
function underlined(node: NodeBox, style: ConnectorStyle) {
  return style.anchor === 'underline' && node.depth > 0;
}

/** The point on the parent where its child edges leave. */
function exitPoint(parent: NodeBox, side: PositionedNode['side'], style: ConnectorStyle): Point {
  return {
    x: side === 'left' ? parent.x : parent.x + parent.width,
    y: parent.y + (underlined(parent, style) ? parent.height : parent.height / 2),
  };
}

/** The point on the child where its incoming edge ends. */
function entryPoint(node: NodeBox, style: ConnectorStyle): Point {
  return {
    x: node.side === 'left' ? node.x + node.width : node.x,
    y: node.y + (underlined(node, style) ? node.height : node.height / 2),
  };
}

export function edgePath(node: NodeBox, parent: NodeBox, style: ConnectorStyle): string {
  const start = exitPoint(parent, node.side, style);
  const end = entryPoint(node, style);
  const middle = (start.x + end.x) / 2;
  if (style.edge === 'curve')
    return `M${start.x},${start.y} C${middle},${start.y} ${middle},${end.y} ${end.x},${end.y}`;
  // Siblings share one x position in the tree layout, so the trunk at the midpoint is shared.
  const dx = Math.sign(end.x - start.x);
  const dy = Math.sign(end.y - start.y);
  const r = Math.min(ELBOW_RADIUS, Math.abs(middle - start.x), Math.abs(end.y - start.y) / 2);
  if (!dy || !r) return `M${start.x},${start.y} H${middle} V${end.y} H${end.x}`;
  return [
    `M${start.x},${start.y}`,
    `H${middle - dx * r}`,
    `Q${middle},${start.y} ${middle},${start.y + dy * r}`,
    `V${end.y - dy * r}`,
    `Q${middle},${end.y} ${middle + dx * r},${end.y}`,
    `H${end.x}`,
  ].join(' ');
}

export function nodeChrome(node: NodeBox, hasChildren: boolean, style: ConnectorStyle): NodeChrome {
  const left = node.depth > 0 && node.side === 'left';
  const foldOnLeft = left && hasChildren;
  const alignEnd = left && style.leftText === 'end';
  const line = underlined(node, style);
  return {
    textX: alignEnd
      ? node.width - TEXT_PADDING
      : foldOnLeft
        ? FOLD_SLOT + TEXT_PADDING
        : TEXT_PADDING,
    textAnchor: alignEnd ? 'end' : 'start',
    fold: hasChildren
      ? {
          x: foldOnLeft ? FOLD_INSET : node.width - FOLD_INSET,
          y: line ? node.height : node.height / 2,
        }
      : null,
    underline: line ? { x1: 0, x2: node.width, y: node.height } : null,
  };
}
