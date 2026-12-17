// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findNode, pickedBranches, type MindMapDocument } from '../src/core/document';
import { exportBranches, exportBranchHtml, parseIndented } from '../src/core/text-format';
import { mapClipboard, selectedBranches } from '../src/editor/clipboard';
import { mountMindMap } from '../src/editor/mount';
import { EditorStore } from '../src/editor/state';

// ids: root 1, A 2 (a1 3, a2 4), B 5 (b1 6), C 7
const map = (): MindMapDocument => ({
  root: parseIndented('root\n\tA\n\t\ta1\n\t\ta2\n\tB\n\t\tb1\n\tC'),
  sourceName: 'multi.txt',
});
const texts = (store: EditorStore) =>
  store
    .getSnapshot()
    .selection.map((id) => findNode(store.getSnapshot().document.root, id)!.node.text);
const has = (store: EditorStore, id: string) => !!findNode(store.getSnapshot().document.root, id);

describe('picking several branches', () => {
  it('keeps document order and leaves out the root and nodes inside a picked branch', () => {
    const root = map().root;
    expect(pickedBranches(root, ['6', '1', '3', '2']).map((node) => node.text)).toEqual([
      'A',
      'b1',
    ]);
  });

  it('adds with Ctrl+click, takes out, and never empties the selection', () => {
    const store = new EditorStore(map());
    // The root alone gives way to the first node added.
    store.toggleSelect('3');
    expect(texts(store)).toEqual(['a1']);
    store.toggleSelect('6');
    store.toggleSelect('7');
    expect(texts(store)).toEqual(['a1', 'b1', 'C']);
    expect(store.getSnapshot().selectedId).toBe('7');
    // Taking out the cursor hands it to the node added last.
    store.toggleSelect('7');
    expect(store.getSnapshot().selectedId).toBe('6');
    store.toggleSelect('3');
    expect(texts(store)).toEqual(['b1']);
    store.toggleSelect('6');
    expect(texts(store)).toEqual(['b1']);
    store.toggleSelect('1');
    expect(texts(store)).toEqual(['b1']);
  });

  it('ignores a node inside a picked branch, and an ancestor takes in its picked nodes', () => {
    const store = new EditorStore(map());
    store.toggleSelect('2');
    store.toggleSelect('4');
    expect(texts(store)).toEqual(['A']);
    store.select('3');
    store.toggleSelect('6');
    store.toggleSelect('2');
    expect(texts(store)).toEqual(['b1', 'A']);
  });

  it('goes back to the cursor alone on select and on any document change, undo included', () => {
    const store = new EditorStore(map());
    store.toggleSelect('3');
    store.toggleSelect('6');
    store.select('6');
    expect(store.getSnapshot().selection).toEqual(['6']);
    store.toggleSelect('3');
    store.dispatch({ type: 'toggle-fold', id: '2' });
    expect(store.getSnapshot().selection).toEqual(['2']);
    store.toggleSelect('7');
    store.undo();
    expect(store.getSnapshot().selection).toHaveLength(1);
  });
});

describe('acting on several branches', () => {
  it('deletes them in one history entry and moves on from the cursor past deleted siblings', () => {
    const store = new EditorStore(map());
    store.toggleSelect('5');
    store.toggleSelect('3');
    store.toggleSelect('2');
    expect(texts(store)).toEqual(['B', 'A']);
    store.dispatch({ type: 'delete-many', id: '2', ids: store.getSnapshot().selection });
    expect(has(store, '2') || has(store, '5')).toBe(false);
    // From the cursor A: B is deleted with it, so the next root child on A's side, C.
    const { document, selectedId } = store.getSnapshot();
    expect(document.root.children.map((node) => node.text)).toEqual(['C']);
    expect(selectedId).toBe('7');
    store.undo();
    expect(has(store, '2') && has(store, '5') && has(store, '3')).toBe(true);
    expect(store.getSnapshot().canUndo).toBe(false);
  });

  it('copies and cuts them in document order as tab text', () => {
    const store = new EditorStore(map());
    store.toggleSelect('7');
    store.toggleSelect('3');
    const branches = selectedBranches(store.getSnapshot());
    expect(exportBranches(branches)).toBe('a1\nC');
    expect(exportBranches(branches, true)).toBe('- a1\n- C');
    expect(exportBranchHtml(branches)).toBe('<ul><li>a1</li><li>C</li></ul>');

    const data = new Map<string, string>();
    const target = new EventTarget();
    const handlers = mapClipboard(store, () => false);
    handlers.onCut({
      target,
      clipboardData: { getData: () => '', setData: (type, text) => void data.set(type, text) },
      preventDefault() {},
    });
    expect(data.get('text/plain')).toBe('a1\nC');
    expect(has(store, '3') || has(store, '7')).toBe(false);
    store.undo();
    expect(has(store, '3') && has(store, '7')).toBe(true);
  });

  it('still copies the root alone but never cuts it', () => {
    const store = new EditorStore(map());
    expect(selectedBranches(store.getSnapshot()).map((node) => node.text)).toEqual(['root']);
    expect(selectedBranches(store.getSnapshot(), true)).toEqual([]);
  });
});

describe('Ctrl+click on the mounted map', () => {
  let container: HTMLDivElement;
  let dispose: () => void;

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    // jsdom has no pointer capture; the background press takes it.
    Object.assign(HTMLElement.prototype, {
      setPointerCapture() {},
      releasePointerCapture() {},
      hasPointerCapture: () => false,
    });
    container = document.createElement('div');
    document.body.append(container);
    await act(async () => {
      dispose = mountMindMap(container, {
        document: map(),
        platform: {
          openTextDocument: async () => null,
          writeClipboard: async () => {},
          dispose() {},
        },
        measureText: (text, fontSize) => text.length * fontSize * 0.6,
      }).dispose;
    });
  });

  afterEach(async () => {
    await act(async () => dispose());
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  const node = (label: string) =>
    container.querySelector<SVGGElement>(`.node[aria-label="${label}"]`)!;
  const press = (label: string, init: MouseEventInit = {}) =>
    act(async () => {
      node(label).dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ...init }),
      );
    });
  const viewport = () => container.querySelector<HTMLElement>('.map-viewport')!;
  const background = (type: 'pointerdown' | 'pointerup', x: number) =>
    act(async () => {
      const event = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: x,
        clientY: 0,
      });
      // jsdom's MouseEvent has no pointerId; the gestures match press and release by it.
      Object.defineProperty(event, 'pointerId', { value: 1 });
      viewport().dispatchEvent(event);
    });
  const selected = () =>
    [...container.querySelectorAll('.node.selected')].map((g) => g.getAttribute('aria-label'));

  it('selects several, shows the count and a menu of what acts on all of them', async () => {
    await press('A', { ctrlKey: true });
    await press('C', { ctrlKey: true });
    expect(selected()).toEqual(['A', 'C']);
    expect(container.querySelector('.node.cursor')?.getAttribute('aria-label')).toBe('C');
    expect(container.querySelector('.selection-count')?.textContent).toContain('2件を選択');

    await act(async () => {
      node('A').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    });
    expect(selected()).toEqual(['A', 'C']);
    const items = [...container.querySelectorAll('.map-context-menu button')].map(
      (button) => button.textContent,
    );
    expect(items).toHaveLength(6);
    expect(items[0]).toContain('強調');
    expect(items[1]).toContain('削除');
    expect(items[5]).toContain('Obsidian コードブロックとしてコピー');

    await act(async () => {
      [...container.querySelectorAll<HTMLButtonElement>('.map-context-menu button')]
        .find((button) => button.textContent?.includes('削除'))!
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(node('A')).toBeNull();
    expect(node('C')).toBeNull();
    expect(container.querySelector('.selection-count')).toBeNull();
  });

  it('ends on the cursor with Esc, and with a background click but not a pan', async () => {
    await press('A', { ctrlKey: true });
    await press('C', { ctrlKey: true });
    await press('B', { ctrlKey: true });
    await press('B', { ctrlKey: true });
    // B was taken out: the cursor is the node added last that is still selected.
    expect(selected()).toEqual(['A', 'C']);
    await act(async () => {
      viewport().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    });
    expect(selected()).toEqual(['C']);

    await press('A', { ctrlKey: true });
    await background('pointerdown', 10);
    await background('pointerup', 40);
    expect(selected()).toEqual(['A', 'C']);
    await background('pointerdown', 10);
    await background('pointerup', 12);
    expect(selected()).toEqual(['A']);
    expect(container.querySelector('.selection-count')).toBeNull();
  });
});
