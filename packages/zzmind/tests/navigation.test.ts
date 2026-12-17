import { describe, expect, it } from 'vitest';
import { findNode, type MindMapDocument } from '../src/core/document';
import { parseIndented } from '../src/core/text-format';
import { handleMapKey, type ToolbarAction } from '../src/editor/model/keyboard';
import { EditorStore } from '../src/editor/state';
import { layoutTree } from '../src/layout/antv-layout';
import { DEFAULT_LAYOUT } from '../src/layout/types';

const measure = (text: string) => text.length * 8;
// Right: A(a1 a2 a3) B(b1); left: K(k1 k2). Sides follow parseIndented's alternation.
const fixture = (): MindMapDocument => {
  const root = parseIndented('root\n\tA\n\t\ta1\n\t\ta2\n\t\ta3\n\tK\n\t\tk1\n\t\tk2\n\tB\n\t\tb1');
  for (const child of root.children) child.side = child.text === 'K' ? 'left' : 'right';
  return { root, sourceName: 'nav.txt' };
};
const idOf = (store: EditorStore, text: string) => {
  const walk = (node = store.getSnapshot().document.root): string | undefined =>
    node.text === text ? node.id : node.children.map(walk).find(Boolean);
  const id = walk();
  if (!id) throw new Error(text);
  return id;
};
const textOf = (store: EditorStore) =>
  findNode(store.getSnapshot().document.root, store.getSnapshot().selectedId)?.node.text;

function press(store: EditorStore, ...keys: string[]) {
  const action = (name: ToolbarAction) => {
    if (name === 'fold')
      store.dispatch({ type: 'toggle-fold', id: store.getSnapshot().selectedId });
  };
  for (const key of keys) {
    const positions = new Map(
      layoutTree(store.getSnapshot().document.root, DEFAULT_LAYOUT, measure).nodes.map((n) => [
        n.id,
        n,
      ]),
    );
    handleMapKey(
      {
        key,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        isComposing: false,
        preventDefault() {},
      },
      store,
      action,
      positions,
    );
  }
  return textOf(store);
}

describe('visual cursor movement', () => {
  it('enters each side from the root and mirrors ←/→ on the left side', () => {
    const store = new EditorStore(fixture());
    expect(press(store, 'ArrowLeft')).toBe('K');
    expect(press(store, 'ArrowLeft')).toBe('k1');
    expect(press(store, 'ArrowRight', 'ArrowRight')).toBe('root');
    expect(['A', 'B']).toContain(press(store, 'ArrowRight'));
  });

  it('steps through siblings with ↑/↓ and continues into the next branch at the same depth', () => {
    const store = new EditorStore(fixture());
    store.select(idOf(store, 'A'));
    expect(press(store, 'ArrowDown')).toBe('B');
    expect(press(store, 'ArrowDown')).toBe('B');
    store.select(idOf(store, 'a3'));
    expect(press(store, 'ArrowDown')).toBe('b1');
    expect(press(store, 'ArrowUp', 'ArrowUp')).toBe('a2');
  });

  it('keeps ↑/↓ on the same level from a middle node instead of entering its children', () => {
    const root = parseIndented(
      'root\n\tA\n\t\ta1\n\t\t\tx1\n\t\t\tx2\n\t\ta2\n\t\t\ty1\n\tB\n\t\tb1',
    );
    for (const child of root.children) child.side = 'right';
    const store = new EditorStore({ root, sourceName: 'middle.txt' });
    store.select(idOf(store, 'a1'));
    expect(press(store, 'ArrowDown')).toBe('a2');
    expect(press(store, 'ArrowDown')).toBe('b1');
    expect(press(store, 'ArrowUp', 'ArrowUp')).toBe('a1');
  });

  it('enters the child drawn level with the parent', () => {
    const store = new EditorStore(fixture());
    store.select(idOf(store, 'A'));
    expect(press(store, 'ArrowRight')).toBe('a2');
  });

  it('keeps moving naturally around Space folding', () => {
    const store = new EditorStore(fixture());
    store.select(idOf(store, 'A'));
    expect(press(store, ' ', 'ArrowDown')).toBe('B');
    expect(press(store, 'ArrowUp', 'ArrowRight')).toBe('A');
    expect(findNode(store.getSnapshot().document.root, idOf(store, 'A'))?.node.fold).toBe(false);
    expect(press(store, 'ArrowRight')).toBe('a2');
    // Folding from a child: go back to the parent, fold, and continue to the next sibling.
    expect(press(store, 'ArrowLeft', ' ', 'ArrowDown')).toBe('B');
  });
});
