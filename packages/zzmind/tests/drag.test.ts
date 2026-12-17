import { describe, expect, it } from 'vitest';
import { findNode } from '../src/core/document';
import { parseIndented } from '../src/core/text-format';
import { dropSlot, resolveDrop } from '../src/editor/model/drag-session';
import { EditorStore } from '../src/editor/state';
import type { PositionedNode } from '../src/layout/types';

// root(1): a(2, right)[a1(3), a2(4)], b(5, left), c(6, right)
const tree = () => parseIndented('root\n\ta\n\t\ta1\n\t\ta2\n\tb\n\tc');
const box = (
  id: string,
  x: number,
  y: number,
  depth: number,
  side: 'left' | 'right',
  parentId?: string,
): PositionedNode => ({
  id,
  ...(parentId && { parentId }),
  x,
  y,
  width: 30,
  height: 20,
  lines: [id],
  depth,
  side,
  fontSize: 16,
  lineHeight: 19,
});
const nodes: PositionedNode[] = [
  { ...box('1', 0, 40, 0, 'right'), width: 40 },
  box('2', 60, 0, 1, 'right', '1'),
  box('3', 110, -10, 2, 'right', '2'),
  box('4', 110, 20, 2, 'right', '2'),
  box('5', -50, 40, 1, 'left', '1'),
  box('6', 60, 60, 1, 'right', '1'),
];
const drop = (source: string, x: number, y: number, scale = 1) =>
  resolveDrop(tree(), nodes, source, { x, y }, scale);

describe('resolveDrop', () => {
  it('drops into the middle of a node and before/after it at its ends', () => {
    expect(drop('3', 120, 30)).toMatchObject({ placement: 'child', parentId: '4', index: 0 });
    expect(drop('3', 120, 38)).toMatchObject({ placement: 'after', parentId: '2', index: 2 });
    expect(drop('6', 120, 21)).toMatchObject({ placement: 'before', parentId: '2', index: 1 });
  });

  it('gives the space beside a parent to it, at the position of the pointer among its children', () => {
    // Below a: the next main branch on the right is c (b is on the left), so before c.
    expect(drop('3', 70, 35)).toMatchObject({
      targetId: '6',
      placement: 'before',
      parentId: '1',
      index: 2,
      side: 'right',
    });
    expect(drop('3', 70, 200)).toBeNull();
    // Between a and its children: before a2, by height.
    expect(drop('6', 100, 15)).toMatchObject({ placement: 'before', parentId: '2', index: 1 });
    // Left of the root, below b: after b on the left side.
    expect(drop('6', -10, 70)).toMatchObject({ parentId: '1', index: 2, side: 'left' });
  });

  it('places between siblings however far apart they are', () => {
    const far = nodes.map((node) => (node.id === '4' ? { ...node, y: 200 } : node));
    const target = resolveDrop(tree(), far, '6', { x: 120, y: 100 }, 1);
    expect(target).toMatchObject({ targetId: '4', placement: 'before', parentId: '2', index: 1 });
    expect(dropSlot(target!, far, '6')).toMatchObject({ x: 110, y: 100, side: 'right', depth: 2 });
  });

  it('makes the space beside a node without shown children a drop into it', () => {
    expect(drop('6', 145, 0)).toMatchObject({ placement: 'child', parentId: '3', index: 0 });
    const target = drop('6', -60, 50);
    expect(target).toMatchObject({ placement: 'child', parentId: '5', index: 0 });
    expect(dropSlot(target!, nodes, '6')).toMatchObject({ x: -122, y: 45, side: 'left' });
    expect(drop('6', 250, 0)).toBeNull();
  });

  it('reports the gap after a node as before the next sibling; only the last keeps after', () => {
    expect(drop('6', 120, 8)).toMatchObject({ targetId: '4', placement: 'before', index: 1 });
    expect(drop('6', 120, 38)).toMatchObject({ targetId: '4', placement: 'after', index: 2 });
  });

  it('ignores the dragged branch and drops that change nothing', () => {
    expect(drop('2', 120, 0)).toBeNull();
    expect(drop('3', 120, 21)).toBeNull(); // before its next sibling: where it already is
    expect(drop('3', 75, 10)).toBeNull(); // into its own parent
  });

  it('drops onto the root on the side of the pointer', () => {
    expect(drop('6', 10, 50)).toMatchObject({ parentId: '1', side: 'left', index: 3 });
    expect(drop('6', 30, 50)).toBeNull();
    expect(drop('3', 30, 50)).toMatchObject({ parentId: '1', side: 'right' });
  });

  it('keeps the sibling bands usable when zoomed out', () => {
    // At 10% the bands would be under 1px; they take the whole node instead of the middle.
    expect(drop('6', 120, 29, 0.1)).toMatchObject({ placement: 'before', parentId: '2' });
    expect(drop('6', 120, 31, 0.1)).toMatchObject({ placement: 'after', parentId: '2' });
  });
});

describe('move with a position', () => {
  it('reorders within the parent and moves a main branch across sides in one step each', () => {
    const store = new EditorStore({ root: tree(), sourceName: 't.txt' });
    store.dispatch({ type: 'move', id: '3', parentId: '2', index: 2 });
    expect(
      findNode(store.getSnapshot().document.root, '2')?.node.children.map((n) => n.id),
    ).toEqual(['4', '3']);
    store.dispatch({ type: 'move', id: '6', parentId: '1', index: 4, side: 'left' });
    expect(findNode(store.getSnapshot().document.root, '6')?.node.side).toBe('left');
    store.undo();
    expect(findNode(store.getSnapshot().document.root, '6')?.node.side).toBe('right');
    store.undo();
    expect(store.getSnapshot().canUndo).toBe(false);
  });

  it('keeps the drop anchor (the new parent) still on undo and redo of the move', () => {
    const store = new EditorStore({ root: tree(), sourceName: 't.txt' });
    store.select('3');
    store.dispatch({ type: 'move', id: '3', parentId: '6', index: 0 }, { anchorId: '6' });
    store.dispatch({ type: 'set-text', id: '5', text: 'b2' });
    // A change without an anchor keeps the selection still, as before.
    store.undo();
    expect(store.getSnapshot().layoutChange.anchorId).toBe('5');
    store.undo();
    expect(store.getSnapshot().layoutChange.anchorId).toBe('6');
    store.redo();
    expect(store.getSnapshot().layoutChange.anchorId).toBe('6');
  });

  it('drops the side when a main branch moves deeper and rejects no-op positions', () => {
    const store = new EditorStore({ root: tree(), sourceName: 't.txt' });
    store.dispatch({ type: 'move', id: '3', parentId: '2', index: 1 });
    store.dispatch({ type: 'move', id: '6', parentId: '1', index: 3, side: 'right' });
    expect(store.getSnapshot().canUndo).toBe(false);
    store.dispatch({ type: 'move', id: '5', parentId: '4', index: 0 });
    expect(findNode(store.getSnapshot().document.root, '5')?.node.side).toBeUndefined();
  });
});
