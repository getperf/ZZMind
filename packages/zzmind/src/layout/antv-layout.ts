import { compactBox, mindmap, type HierarchyData } from '@antv/hierarchy';
import type { MindMapNode, Side } from '../core/document';
import { alignSingleChildBottoms } from './align';
import { blockLayout } from './block-layout';
import { wrapText } from './text-layout';
import {
  lineHeightFor,
  type LayoutOptions,
  type LayoutResult,
  type MeasureText,
  type PositionedNode,
} from './types';

interface LayoutInput extends HierarchyData {
  id: string;
  side: Side;
  width: number;
  height: number;
  children: LayoutInput[];
}

const DEFAULT_FONT_SIZE = 16;

type Metrics = Pick<
  PositionedNode,
  'lines' | 'width' | 'height' | 'depth' | 'side' | 'fontSize' | 'lineHeight'
>;

/**
 * Lays out the tree. `reserveId` names a node laid out at least as wide as the wrap width, e.g.
 * the one being typed into, so its text grows inside room already made instead of pushing the
 * map on each keystroke.
 */
export function layoutTree(
  tree: MindMapNode,
  options: LayoutOptions,
  measure: MeasureText,
  reserveId?: string,
): LayoutResult {
  const metrics = new Map<string, Metrics>();

  /** `inherited`: an ancestor is emphasized, which covers this node too. */
  function project(
    node: MindMapNode,
    side: Side = 'right',
    depth = 0,
    inherited = false,
  ): LayoutInput {
    const emphasized = inherited || !!node.highlight;
    const fontSize =
      options.fontSizes[Math.min(depth, options.fontSizes.length - 1)] ?? DEFAULT_FONT_SIZE;
    const lineHeight = lineHeightFor(fontSize);
    const bold = emphasized && !!options.boldHighlight;
    const measureLine = (text: string) => measure(text, fontSize, bold, options.fontFamily);
    const lines = wrapText(node.text, options.wrapEm * fontSize, measureLine, options.wrap);
    const reserved = node.id === reserveId ? options.wrapEm * fontSize : 0;
    const width =
      Math.max(24, reserved, ...lines.map(measureLine)) + 8 + (node.children.length ? 18 : 0);
    const height = Math.max(1, lines.length) * lineHeight + 4 + options.padBottom;
    metrics.set(node.id, { lines, width, height, depth, side, fontSize, lineHeight });
    return {
      id: node.id,
      side,
      width,
      height,
      children: node.fold
        ? []
        : node.children.map((child) =>
            project(child, depth === 0 ? (child.side ?? 'right') : side, depth + 1, emphasized),
          ),
    };
  }

  const input = project(tree);
  const nodes: PositionedNode[] = [];
  const push = (id: string, x: number, y: number, parentId?: string) => {
    const measured = metrics.get(id);
    if (!measured) throw new Error(`no size for node ${id}`);
    const positioned: PositionedNode = { id, ...measured, x, y };
    if (parentId !== undefined) positioned.parentId = parentId;
    nodes.push(positioned);
  };

  if (options.algorithm === 'block') {
    for (const node of blockLayout(input, options.hgap * 2, options.vgap * 2))
      push(node.id, node.x, node.y, node.parentId);
  } else {
    const algorithm = options.algorithm === 'mindmap' ? mindmap : compactBox;
    const root = algorithm(input, {
      direction: 'H',
      getId: (data) => String(data.id),
      getWidth: (data) => Number(data.width),
      getHeight: (data) => Number(data.height),
      getHGap: () => options.hgap,
      getVGap: () => options.vgap,
      getSide: (node) => (node.data.side === 'left' ? 'left' : 'right'),
      getSubTreeSep: () => 0,
    });
    root.eachNode((node) => push(node.id, node.x + node.hgap, node.y + node.vgap, node.parent?.id));
  }

  // AntV gap options are per side, so the space between two nodes is twice the value.
  if (options.align === 'bottom')
    alignSingleChildBottoms(nodes, options.hgap * 2, options.vgap * 2);

  const center = nodes.find((node) => node.id === tree.id);
  if (!center) throw new Error('the layout has no root');
  const cx = center.x + center.width / 2;
  const cy = center.y + center.height / 2;
  nodes.forEach((node) => {
    node.x -= cx;
    node.y -= cy;
  });

  const left = Math.min(...nodes.map((node) => node.x));
  const top = Math.min(...nodes.map((node) => node.y));
  const right = Math.max(...nodes.map((node) => node.x + node.width));
  const bottom = Math.max(...nodes.map((node) => node.y + node.height));
  return { nodes, bounds: { x: left, y: top, width: right - left, height: bottom - top } };
}
