// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flatten, type MindMapDocument } from '../src/core/document';
import { parseIndented } from '../src/core/text-format';
import { inlineBox, MIN_EDIT_PX, withText } from '../src/editor/model/inline-edit';
import { preserveAnchor } from '../src/camera/camera';
import { mountMindMap } from '../src/editor/mount';
import { EditorStore } from '../src/editor/state';
import { layoutTree } from '../src/layout/antv-layout';
import { DEFAULT_LAYOUT, type PositionedNode } from '../src/layout/types';

const doc = (): MindMapDocument => ({
  root: parseIndented('root\n\tKeep\n\t\tgood\n\tProblem'),
  sourceName: 'kpt.txt',
});

const placed = (patch: Partial<PositionedNode> = {}): PositionedNode => ({
  id: 'n',
  x: 100,
  y: 50,
  width: 80,
  height: 23,
  lines: ['text'],
  depth: 1,
  side: 'right',
  fontSize: 16,
  lineHeight: 19,
  ...patch,
});

describe('inline edit helpers', () => {
  it('replaces one text and shares the untouched branches', () => {
    const { root } = doc();
    const [keep, problem] = root.children;
    const next = withText(root, keep!.children[0]!.id, 'better');
    expect(next).not.toBe(root);
    expect(next.children[1]).toBe(problem);
    expect(next.children[0]!.children[0]!.text).toBe('better');
    expect(root.children[0]!.children[0]!.text).toBe('good');
    expect(withText(root, keep!.id, 'Keep')).toBe(root);
  });

  it('lays the textarea over the text block in screen px, mirrored for end-aligned text', () => {
    const camera = { x: 10, y: 20, scale: 2 };
    const start = inlineBox(placed(), { textX: 4, textAnchor: 'start' }, false, camera, 13.75);
    expect(start).toEqual({
      left: 10 + 104 * 2,
      top: 20 + 52 * 2,
      width: (80 - 8 + 2) * 2,
      height: 19 * 2,
      fontSize: 32,
      lineHeight: 38,
      align: 'left',
    });
    const end = inlineBox(placed(), { textX: 76, textAnchor: 'end' }, false, camera, 13.75);
    expect(end.left + end.width).toBeCloseTo(10 + (100 + 76) * 2);
    expect(end.align).toBe('right');
    // The fold slot is not text, and the width never exceeds the wrap width.
    expect(inlineBox(placed(), { textX: 4, textAnchor: 'start' }, true, camera, 13.75).width).toBe(
      (80 - 8 - 18 + 2) * 2,
    );
    const wide = placed({ width: 400 });
    expect(inlineBox(wide, { textX: 4, textAnchor: 'start' }, false, camera, 10).width).toBe(
      (160 + 2) * 2,
    );
  });

  it('draws the textarea larger than a zoomed-out node, from the same text origin', () => {
    const camera = { x: 10, y: 20, scale: 0.25 };
    const k = MIN_EDIT_PX / 16;
    const start = inlineBox(placed(), { textX: 4, textAnchor: 'start' }, false, camera, 13.75);
    expect(start.fontSize).toBe(MIN_EDIT_PX);
    expect(start.lineHeight).toBeCloseTo(19 * k);
    expect(start.width).toBeCloseTo((80 - 8 + 2) * k);
    expect([start.left, start.top]).toEqual([10 + 104 * 0.25, 20 + 52 * 0.25]);
    // End-aligned text keeps its right end at the node's text origin.
    const end = inlineBox(placed(), { textX: 76, textAnchor: 'end' }, false, camera, 13.75);
    expect(end.left + end.width).toBeCloseTo(10 + 176 * 0.25);
  });
});

describe('amended history', () => {
  it('folds the text of a new node into its add, so one undo removes both', () => {
    const store = new EditorStore(doc());
    store.dispatch({ type: 'add-child', id: '2' });
    const added = store.getSnapshot().selectedId;
    store.dispatch({ type: 'set-text', id: added, text: 'typed' }, { amend: true });
    expect(flatten(store.getSnapshot().document.root).some((n) => n.text === 'typed')).toBe(true);
    store.undo();
    expect(flatten(store.getSnapshot().document.root)).toHaveLength(4);
    expect(store.getSnapshot().canUndo).toBe(false);
    store.redo();
    expect(flatten(store.getSnapshot().document.root).some((n) => n.text === 'typed')).toBe(true);
  });
});

describe('inline editing in the mounted editor', () => {
  let container: HTMLElement;
  let dispose = () => {};

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    container = document.createElement('div');
    document.body.append(container);
    await act(async () => {
      dispose = mountMindMap(container, {
        document: doc(),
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

  const viewport = () => container.querySelector<HTMLElement>('.map-viewport')!;
  const textarea = () => container.querySelector<HTMLTextAreaElement>('textarea.inline-editor');
  const texts = () =>
    [...container.querySelectorAll('.node')].map((n) => n.getAttribute('aria-label'));
  const key = async (target: HTMLElement, init: KeyboardEventInit) =>
    act(async () => {
      target.dispatchEvent(
        new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }),
      );
    });
  const type = async (value: string) =>
    act(async () => {
      const input = textarea()!;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
        input,
        value,
      );
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

  it('adds with Tab, types, commits with Enter and keeps map keys out of the textarea', async () => {
    viewport().focus();
    await key(viewport(), { key: 'Tab' });
    expect(textarea()).not.toBeNull();
    expect(document.activeElement).toBe(textarea());
    await type('Try');
    // The draft relayouts the map but stays out of the document until committed.
    expect(texts()).toContain('新しいノード');
    // Space and Z are map shortcuts; inside the textarea they do nothing to the map.
    await key(textarea()!, { key: 'z' });
    await key(textarea()!, { key: 'Enter' });
    expect(textarea()).toBeNull();
    expect(texts()).toContain('Try');
    expect(document.activeElement).toBe(viewport());
  });

  it('types a new node inside room reserved up to the wrap width; a node with children keeps its width', async () => {
    viewport().focus();
    await key(viewport(), { key: 'Tab' });
    await type('a');
    const reserved = textarea()!.style.width;
    await type('abcdef');
    expect(textarea()!.style.width).toBe(reserved);
    await key(textarea()!, { key: 'Escape' });
    // The center has children: its width follows the draft.
    await key(viewport(), { key: 'Home' });
    await key(viewport(), { key: 'F2' });
    await type('r');
    const short = textarea()!.style.width;
    await type('root and more');
    expect(parseFloat(textarea()!.style.width)).toBeGreaterThan(parseFloat(short));
    expect(parseFloat(short)).toBeLessThan(parseFloat(reserved));
  });

  it('ignores Enter while the IME is composing', async () => {
    await key(viewport(), { key: 'F2' });
    await type('ルート');
    await key(textarea()!, { key: 'Enter', isComposing: true });
    expect(textarea()).not.toBeNull();
    await key(textarea()!, { key: 'Escape' });
    expect(texts()[0]).toBe('root');
  });

  it('takes back a new node on Esc, and Tab continues with a child in one undo each', async () => {
    viewport().focus();
    await key(viewport(), { key: 'Tab' });
    await type('Keep2');
    await key(textarea()!, { key: 'Tab' });
    expect(textarea()).not.toBeNull();
    await key(textarea()!, { key: 'Escape' });
    expect(texts()).toEqual(['root', 'Keep', 'good', 'Problem', 'Keep2']);
    await key(viewport(), { key: 'z', ctrlKey: true });
    expect(texts()).toEqual(['root', 'Keep', 'good', 'Problem']);
  });

  it('adds a sibling above with Shift+Tab on the map and while typing; Shift+Enter is a newline', async () => {
    const keep = [...container.querySelectorAll('.node')].find(
      (n) => n.getAttribute('aria-label') === 'good',
    )!;
    await act(async () => {
      keep.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
      keep.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }));
    });
    viewport().focus();
    // Shift+Enter on the map adds nothing.
    await key(viewport(), { key: 'Enter', shiftKey: true });
    expect(textarea()).toBeNull();
    await key(viewport(), { key: 'Tab', shiftKey: true });
    expect(textarea()).not.toBeNull();
    // Shift+Enter inside the textarea neither commits nor adds.
    await key(textarea()!, { key: 'Enter', shiftKey: true });
    expect(textarea()).not.toBeNull();
    await type('before');
    await key(textarea()!, { key: 'Enter' });
    expect(texts()).toEqual(['root', 'Keep', 'before', 'good', 'Problem']);
    // While typing, Shift+Tab commits and opens a node above; each add is one undo.
    await key(viewport(), { key: 'Tab', shiftKey: true });
    await type('top');
    await key(textarea()!, { key: 'Tab', shiftKey: true });
    await type('first');
    await key(textarea()!, { key: 'Enter' });
    expect(texts()).toEqual(['root', 'Keep', 'first', 'top', 'before', 'good', 'Problem']);
    await key(viewport(), { key: 'z', ctrlKey: true });
    expect(texts()).toEqual(['root', 'Keep', 'top', 'before', 'good', 'Problem']);
    // Esc on a node just added above takes it back.
    await key(viewport(), { key: 'Tab', shiftKey: true });
    await key(textarea()!, { key: 'Escape' });
    expect(texts()).toEqual(['root', 'Keep', 'top', 'before', 'good', 'Problem']);
  });

  it('enters editing with Ctrl+Enter, all text selected, and leaves it with Ctrl+Enter', async () => {
    viewport().focus();
    await key(viewport(), { key: 'Enter', ctrlKey: true });
    const input = textarea()!;
    expect(input.value).toBe('root');
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 4]);
    await type('center');
    await key(input, { key: 'Enter', ctrlKey: true });
    expect(textarea()).toBeNull();
    expect(texts()[0]).toBe('center');
  });

  it('starts editing the node under the pointer on double-click, but not on its fold button', async () => {
    const node = [...container.querySelectorAll<SVGGElement>('.node')].find(
      (n) => n.getAttribute('aria-label') === 'Keep',
    )!;
    let hit: Element = node.querySelector('rect')!;
    // jsdom has no hit testing; the browser reports the element under the pointer.
    document.elementFromPoint = () => hit;
    hit = node.querySelector('.fold circle')!;
    await act(async () => {
      viewport().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });
    expect(textarea()).toBeNull();
    hit = node.querySelector('rect')!;
    await act(async () => {
      viewport().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });
    expect(textarea()?.value).toBe('Keep');
  });

  it('commits when focus leaves the textarea', async () => {
    await key(viewport(), { key: 'F2' });
    await type('center');
    await act(async () => viewport().focus());
    expect(textarea()).toBeNull();
    expect(texts()[0]).toBe('center');
  });
});

describe('adding a sibling above', () => {
  it('inserts before the node, keeps the root side and does nothing on the root', () => {
    const store = new EditorStore({
      root: {
        id: '0',
        text: 'root',
        children: [
          { id: '1', text: 'R', side: 'right', children: [] },
          { id: '2', text: 'L', side: 'left', children: [] },
        ],
      },
      sourceName: 'sides.txt',
    });
    store.dispatch({ type: 'add-sibling-before', id: '2' });
    const children = store.getSnapshot().document.root.children;
    expect(children.map((n) => n.text)).toEqual(['R', '新しいノード', 'L']);
    expect(children[1]!.side).toBe('left');
    expect(store.getSnapshot().selectedId).toBe(children[1]!.id);
    store.select('0');
    const before = store.getSnapshot();
    store.dispatch({ type: 'add-sibling-before', id: '0' });
    expect(store.getSnapshot()).toBe(before);
  });
});

describe('camera while the edited node grows', () => {
  const measure = (text: string) =>
    [...text].reduce((sum, char) => sum + ((char.codePointAt(0) ?? 0) > 255 ? 14 : 7), 0);
  const root = parseIndented('root\n\tright\n\t\tr1\n\t\tr2\n\tleft\n\t\tl1\n\t\tl2');
  root.children[1]!.side = 'left';
  const camera = { x: 400, y: 300, scale: 0.8 };
  const screen = (node: PositionedNode | undefined, c: typeof camera) => ({
    x: c.x + (node?.x ?? NaN) * c.scale,
    right: c.x + ((node?.x ?? NaN) + (node?.width ?? NaN)) * c.scale,
    y: c.y + (node?.y ?? NaN) * c.scale,
  });

  it.each([
    ['left leaf', 'l1'],
    ['right leaf', 'r1'],
    ['center', 'root'],
  ])('keeps the parent and siblings still while typing into a %s', (_, text) => {
    const id = flatten(root).find((node) => node.text === text)!.id;
    const before = layoutTree(root, DEFAULT_LAYOUT, measure);
    const after = layoutTree(withText(root, id, `${text} grows longer`), DEFAULT_LAYOUT, measure);
    const at = (layout: typeof before, nodeId: string) => layout.nodes.find((n) => n.id === nodeId);
    const kept = preserveAnchor(camera, at(before, id), at(after, id));
    // Every other node keeps its screen position (lines stay single, so heights do not change).
    // The center grows rightward, pushing the right side out; the left side stays.
    const still = before.nodes.filter((n) => n.id !== id && (text !== 'root' || n.side === 'left'));
    expect(still.length).toBeGreaterThan(1);
    for (const node of still) {
      const [moved, was] = [screen(at(after, node.id), kept), screen(node, camera)];
      expect(moved.x).toBeCloseTo(was.x, 6);
      expect(moved.right).toBeCloseTo(was.right, 6);
      expect(moved.y).toBeCloseTo(was.y, 6);
    }
  });
});

it('reserves the wrap width for one node without moving the others while it stays one line', () => {
  const measure = (text: string) => text.length * 7;
  const root = parseIndented('root\n\tright\n\t\tr1\n\t\tr2\n\tleft\n\t\tl1');
  root.children[1]!.side = 'left';
  const id = flatten(root).find((node) => node.text === 'l1')!.id;
  const at = (text: string) =>
    layoutTree(withText(root, id, text), DEFAULT_LAYOUT, measure, id).nodes;
  const short = at('l');
  const edited = short.find((node) => node.id === id)!;
  expect(edited.width).toBe(DEFAULT_LAYOUT.wrapEm * edited.fontSize + 8);
  expect(at('l1 grows longer')).toEqual(
    short.map((node) => (node.id === id ? { ...node, lines: ['l1 grows longer'] } : node)),
  );
});
