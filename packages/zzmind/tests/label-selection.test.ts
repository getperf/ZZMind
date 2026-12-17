import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import type { MindMapNode } from '../src/core/document';
import { MapScene } from '../src/editor/components/MapScene';
import type { LayoutResult, PositionedNode } from '../src/layout/types';
import { XMIND8_PROFILE } from '../src/render/profile';

// A zoomed-out map: depth 1 draws as an overlay label over its own box, which then hid the
// selection.
const placed = (id: string, depth: number, y: number, parentId?: string): PositionedNode =>
  ({
    id,
    depth,
    x: depth * 200,
    y,
    width: 100,
    height: 20,
    side: 'right',
    lines: [id],
    fontSize: 16,
    lineHeight: 19,
    ...(parentId ? { parentId } : {}),
  }) as PositionedNode;
const nodes = [
  placed('root', 0, 0),
  placed('Keep', 1, -400, 'root'),
  placed('Try', 1, 400, 'root'),
];
const layout = {
  nodes,
  bounds: { x: 0, y: -400, width: 300, height: 820 },
} as unknown as LayoutResult;
const models = new Map<string, MindMapNode>(
  nodes.map((node) => [node.id, { id: node.id, text: node.id, children: [] } as MindMapNode]),
);

const scene = (selection: string[]) =>
  renderToStaticMarkup(
    createElement(MapScene, {
      layout,
      models,
      positions: new Map(nodes.map((node) => [node.id, node])),
      profile: XMIND8_PROFILE,
      camera: { x: 100, y: 300, scale: 0.1 },
      selectedId: selection[0]!,
      selection,
      drop: null,
      dragSourceId: null,
      onNodePointerDown: () => {},
      onEdit: () => {},
      onFold: () => {},
    }),
  );

it('frames the label of a selected node that the zoom turned into a label', () => {
  const html = scene(['Keep']);
  expect(html).toContain('class="overlay-labels"');
  expect(html.match(/label-selection/g)).toHaveLength(1);
  // The frame sits on the label of Keep (y = 300 + (-400 + 2 + 9.5) × 0.1), before its text.
  const frame = html.match(/<rect class="label-selection" x="[^"]+" y="([^"]+)"/);
  expect(Number(frame?.[1])).toBeCloseTo(261.15 - (XMIND8_PROFILE.camera.overlayPx * 1.6) / 2);
  expect(html.indexOf('label-selection')).toBeLessThan(html.indexOf('>Keep</text>'));
});

it('draws no label frame for the root, which keeps its own box', () => {
  expect(scene(['root'])).not.toContain('label-selection');
});

it('marks the cursor of a multi-selection among labels', () => {
  const html = scene(['Try', 'Keep']);
  expect(html.match(/label-selection/g)).toHaveLength(2);
  expect(html).toContain('label-selection cursor');
});
