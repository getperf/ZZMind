import { expect, it } from 'vitest';
import { edgePath, nodeChrome } from '../src/render/connectors';
import { DEFAULT_FONT_FAMILY, DEFAULT_LAYOUT } from '../src/layout/types';
import { detailLevel, nodeDetail, overlayLabels } from '../src/render/lod';
import { measureLayout } from '../src/render/metrics';
import { resolveLayoutOptions } from '../src/render/resolve';
import { XMIND8_PROFILE } from '../src/render/profile';
import { SIMPLEMIND_PROFILE } from './fixtures/simplemind-profile';

const style = SIMPLEMIND_PROFILE.connector;
const parent = { x: 0, y: 0, width: 100, height: 20, side: 'right', depth: 1 } as const;

it('joins edge ends at vertical middles with a horizontal-tangent curve', () => {
  const right = { x: 120, y: 40, width: 60, height: 40, side: 'right', depth: 2 } as const;
  expect(edgePath(right, parent, style)).toBe('M100,10 C110,10 110,60 120,60');
  const leftParent = { ...parent, side: 'left' } as const;
  const left = { x: -80, y: 0, width: 60, height: 20, side: 'left', depth: 2 } as const;
  expect(edgePath(left, leftParent, style)).toBe('M0,10 C-10,10 -10,10 -20,10');
});

it('places the fold button on the far side, and on the left only for left branches', () => {
  const node = { ...parent, height: 40 };
  const plain = { textAnchor: 'start', underline: null };
  expect(nodeChrome(node, false, style)).toEqual({ ...plain, textX: 4, fold: null });
  expect(nodeChrome(node, true, style)).toEqual({ ...plain, textX: 4, fold: { x: 91, y: 20 } });
  expect(nodeChrome({ ...node, side: 'left' }, true, style)).toEqual({
    ...plain,
    textX: 22,
    fold: { x: 9, y: 20 },
  });
  expect(nodeChrome({ ...node, side: 'left', depth: 0 }, true, style).fold).toEqual({
    x: 91,
    y: 20,
  });
});

const xmind = XMIND8_PROFILE.connector;

it('connects XMind8-style edges from underline end to underline start through an elbow', () => {
  const child = { x: 120, y: 40, width: 60, height: 40, side: 'right', depth: 2 } as const;
  expect(edgePath(child, parent, xmind)).toBe(
    'M100,20 H106 Q110,20 110,24 V76 Q110,80 114,80 H120',
  );
  const level = { ...child, y: 0, height: 20 };
  expect(edgePath(level, parent, xmind)).toBe('M100,20 H110 V20 H120');
});

it('keeps the root box anchor at its middle under the XMind8 style', () => {
  const root = { x: -50, y: -20, width: 100, height: 40, side: 'right', depth: 0 } as const;
  const child = { x: 70, y: 0, width: 60, height: 20, side: 'right', depth: 1 } as const;
  expect(edgePath(child, root, xmind)).toBe('M50,0 H56 Q60,0 60,4 V16 Q60,20 64,20 H70');
  expect(nodeChrome(root, true, xmind).underline).toBeNull();
});

it('underlines XMind8-style nodes and right-aligns left-branch text next to the parent', () => {
  const left = { x: 0, y: 0, width: 100, height: 40, side: 'left', depth: 2 } as const;
  expect(nodeChrome(left, true, xmind)).toEqual({
    textX: 96,
    textAnchor: 'end',
    fold: { x: 9, y: 40 },
    underline: { x1: 0, x2: 100, y: 40 },
  });
  expect(nodeChrome({ ...left, side: 'right' }, false, xmind)).toEqual({
    textX: 4,
    textAnchor: 'start',
    fold: null,
    underline: { x1: 0, x2: 100, y: 40 },
  });
});

it('measures density, line counts and single-child steps of a layout', () => {
  const node = (id: string, y: number, height: number, depth: number, parentId?: string) => ({
    id,
    x: depth * 100,
    y,
    width: 80,
    height,
    depth,
    side: 'right' as const,
    lines: height > 30 ? ['a', 'b'] : ['a'],
    fontSize: 16,
    lineHeight: 19,
    ...(parentId ? { parentId } : {}),
  });
  const metrics = measureLayout({
    nodes: [node('r', 0, 20, 0), node('a', 0, 20, 1, 'r'), node('b', 0, 40, 2, 'a')],
    bounds: { x: 0, y: 0, width: 280, height: 40 },
  });
  expect(metrics).toEqual({
    nodes: 3,
    width: 280,
    height: 40,
    aspect: 7,
    fill: 0.571,
    multiLineNodes: 1,
    lines: 4,
    singleChildPairs: 1,
    singleChildSteps: 1,
  });
});

it('resolves profile axes and the density slider into layout options', () => {
  const middle = { hspace: 25, vspace: 25, overrides: {} };
  expect(resolveLayoutOptions(SIMPLEMIND_PROFILE, middle)).toEqual({
    ...DEFAULT_LAYOUT,
    boldHighlight: true,
    fontFamily: DEFAULT_FONT_FAMILY,
  });
  const xmind16 = {
    ...XMIND8_PROFILE,
    algorithm: 'mindmap' as const,
    typography: { ...XMIND8_PROFILE.typography, fontSize: 16 },
  };
  expect(resolveLayoutOptions(xmind16, middle, 18.75)).toEqual({
    algorithm: 'mindmap',
    fontSizes: [20, 18, 16],
    wrapEm: 18.75,
    wrap: 'balanced',
    hgap: 8,
    vgap: 4,
    align: 'bottom',
    padBottom: 3,
    boldHighlight: true,
    fontFamily: DEFAULT_FONT_FAMILY,
  });
  const wide = resolveLayoutOptions(xmind16, { hspace: 100, vspace: 100, overrides: {} });
  expect([wide.hgap, wide.vgap]).toEqual([26, 14]);
});

// Rule tests keep the 5px threshold their figures were written for; the profiles use 6px.
const camera = { ...SIMPLEMIND_PROFILE.camera, textPx: 5, overlayDepth: 1 };

it('draws text in full or as bars by on-screen size, with no one-line stage', () => {
  expect([12, 8.3, 5, 4.9].map((px) => detailLevel(px, camera))).toEqual([
    'full',
    'full',
    'full',
    'greek',
  ]);
  expect(detailLevel(4.9, { ...camera, textPx: 4 })).toBe('full');
  // The root has no overlay label, so it keeps its text at any zoom.
  expect(nodeDetail({ depth: 0, fontSize: 23 }, 0.1, camera)).toBe('full');
  expect(nodeDetail({ depth: 1, fontSize: 20 }, 0.1, camera)).toBe('greek');
});

it('replaces reduced main branch text in place with labels, shallower ones winning', () => {
  const node = (id: string, depth: number, y: number, text: string) => ({
    id,
    x: 0,
    y,
    width: 100,
    height: 20,
    depth,
    side: 'right' as const,
    lines: [text],
    fontSize: 16,
    lineHeight: 19,
  });
  const nodes = [
    node('r', 0, 0, 'root'),
    node('a', 1, 10, 'Todo'),
    node('b', 1, 400, 'KPT'),
    node('c', 2, 800, 'leaf'),
  ];
  // 'b' stands for a left-branch node whose text is right-aligned.
  const origin = (n: { id: string }) =>
    n.id === 'b' ? { x: 96, anchor: 'end' as const } : { x: 4, anchor: 'start' as const };
  expect(overlayLabels(nodes, { x: 0, y: 0, scale: 1 }, camera, origin)).toEqual([]);
  // 16px × 0.4 = 6.4px: the node text is still drawn, so no labels.
  expect(overlayLabels(nodes, { x: 0, y: 0, scale: 0.4 }, camera, origin)).toEqual([]);
  const labels = overlayLabels(nodes, { x: 10, y: 0, scale: 0.1 }, camera, origin);
  expect(labels.map((label) => [label.id, label.anchor])).toEqual([
    ['a', 'start'],
    ['b', 'end'],
  ]);
  expect(labels[0]?.x).toBeCloseTo(10.4);
  expect(labels[0]?.y).toBeCloseTo(2.15);
  expect(labels[1]?.x).toBeCloseTo(19.6);
  const crowded = [...nodes, node('d', 1, 12, 'Keep')];
  const ids = overlayLabels(crowded, { x: 0, y: 0, scale: 0.1 }, camera, origin).map((l) => l.id);
  expect(ids).toEqual(['a', 'b']);
  expect(
    overlayLabels(nodes, { x: 0, y: 0, scale: 0.1 }, { ...camera, overlayDepth: 0 }, origin),
  ).toEqual([]);
});

it('waits for labels until every main branch up to overlayDepth turns into bars', () => {
  const sized = (id: string, depth: number, fontSize: number) => ({
    id,
    x: 0,
    y: depth * 100,
    width: 100,
    height: 20,
    depth,
    side: 'right' as const,
    lines: [id],
    fontSize,
    lineHeight: fontSize * 1.2,
  });
  // Level-scaled sizes 20/18/16px with depth 2 labels.
  const nodes = [sized('root', 0, 20), sized('Todo', 1, 18), sized('review', 2, 16)];
  const deep = { ...camera, overlayDepth: 2 };
  const origin = () => ({ x: 4, anchor: 'start' as const });
  const ids = (scale: number) =>
    overlayLabels(nodes, { x: 0, y: 0, scale }, deep, origin).map((label) => label.id);
  // 29%: depth 2 is 4.6px (bars) while depth 1 is 5.2px; a 9px label would outgrow its parent.
  expect(ids(0.29)).toEqual([]);
  // 26%: depth 1 and 2 are bars; the root still drawing 5.2px text does not hold labels back.
  expect(ids(0.26)).toEqual(['Todo', 'review']);
});
