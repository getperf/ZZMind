// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { showNode } from '../src/camera/camera';
import { executeCommand } from '../src/core/commands';
import { findNode, flatten, type MindMapDocument } from '../src/core/document';
import { parseIndented } from '../src/core/text-format';
import { mountMindMap, type MindMapHandle } from '../src/editor/mount';
import {
  foldedAncestors,
  normalizeSearch,
  searchMatches,
  stepMatch,
  withPathOpen,
} from '../src/editor/model/search';
import type { PositionedNode } from '../src/layout/types';

// root ─ A ─ A1 ─ A1a ─ A1a1
//      │    └ A2 ─ A2a
//      └ B ─ B1 ─ B1a
const doc = (): MindMapDocument => ({
  root: parseIndented(
    'root\n\tA\n\t\tA1\n\t\t\tA1a\n\t\t\t\tA1a1\n\t\tA2\n\t\t\tA2a\n\tB\n\t\tB1\n\t\t\tB1a',
  ),
  sourceName: 'f.txt',
});
const idOf = (document: MindMapDocument, text: string) =>
  flatten(document.root).find((node) => node.text === text)!.id;
const textOf = (document: MindMapDocument, ids: string[]) =>
  ids.map((id) => findNode(document.root, id)!.node.text);
const visible = (root: MindMapDocument['root']) => flatten(root, true).map((node) => node.text);
/** Every node with children folded but the root: only root, A and B are shown. */
const folded = (): MindMapDocument => {
  const document = doc();
  for (const node of flatten(document.root))
    if (node !== document.root && node.children.length) node.fold = true;
  return document;
};

describe('search matches', () => {
  it('finds nodes in document order, folded branches included', () => {
    const document = folded();
    expect(textOf(document, searchMatches(document.root, 'a1'))).toEqual(['A1', 'A1a', 'A1a1']);
    expect(searchMatches(document.root, '  ')).toEqual([]);
    expect(searchMatches(document.root, 'zzz')).toEqual([]);
  });

  it('ignores case, full-width forms, and a line break inside a node', () => {
    const root = parseIndented('root\n\tptune-task スケルトン\n\tMockPtuneSyncClient');
    const document = { root, sourceName: 'x' };
    expect(textOf(document, searchMatches(root, 'ＰＴＵＮＥ'))).toEqual([
      'ptune-task スケルトン',
      'MockPtuneSyncClient',
    ]);
    root.children[0]!.text = 'ptune-\ntask';
    expect(searchMatches(root, 'ptune-task')).toEqual([root.children[0]!.id]);
    root.children[0]!.text = 'pull\ncommand';
    expect(searchMatches(root, 'pull command')).toEqual([root.children[0]!.id]);
    expect(normalizeSearch(' Ａ\t b ')).toBe('a b');
  });

  it('steps around at both ends', () => {
    expect(stepMatch(-1, 3, 1)).toBe(0);
    expect(stepMatch(2, 3, 1)).toBe(0);
    expect(stepMatch(0, 3, -1)).toBe(2);
    expect(stepMatch(-1, 3, -1)).toBe(1);
    expect(stepMatch(0, 0, 1)).toBe(-1);
  });
});

describe('the way to a match', () => {
  it('opens only the way to the node, in a copy', () => {
    const document = folded();
    const a1a = idOf(document, 'A1a');
    expect(foldedAncestors(document.root, a1a)).toEqual([
      idOf(document, 'A'),
      idOf(document, 'A1'),
    ]);
    const shown = withPathOpen(document.root, a1a);
    // A1a itself stays folded: what is below the match is left as it was.
    expect(visible(shown)).toEqual(['root', 'A', 'A1', 'A1a', 'A2', 'B']);
    // The document keeps its folds.
    expect(visible(document.root)).toEqual(['root', 'A', 'B']);
    // Nothing folded on the way: the same tree.
    expect(withPathOpen(document.root, idOf(document, 'B'))).toBe(document.root);
    expect(withPathOpen(document.root, undefined)).toBe(document.root);
  });

  it('keeps the way open with the reveal command, and only that way', () => {
    const document = folded();
    const a1a = idOf(document, 'A1a');
    const revealed = executeCommand(document, { type: 'reveal', id: a1a }, () => 'x')!.document;
    expect(visible(revealed.root)).toEqual(['root', 'A', 'A1', 'A1a', 'A2', 'B']);
    // Already open: no history entry.
    expect(executeCommand(revealed, { type: 'reveal', id: a1a }, () => 'x')).toBeUndefined();
  });
});

describe('the camera on a match', () => {
  const node = { x: 1000, y: 500, width: 100, height: 20 } as PositionedNode;
  const viewport = { width: 800, height: 600 };

  it('pans to a readable node and keeps the zoom', () => {
    const next = showNode({ x: 0, y: 0, scale: 1 }, node, viewport, 0.5, 1.3);
    expect(next.scale).toBe(1);
    expect(next.x + (node.x + node.width) * next.scale).toBeLessThanOrEqual(viewport.width);
  });

  it('zooms in around a node whose text would be grey bars', () => {
    const next = showNode({ x: 0, y: 0, scale: 0.2 }, node, viewport, 0.5, 1.3);
    expect(next.scale).toBe(1.3);
    expect(next.x + (node.x + node.width / 2) * next.scale).toBeCloseTo(viewport.width / 2);
    expect(next.y + (node.y + node.height / 2) * next.scale).toBeCloseTo(viewport.height / 2);
  });
});

describe('the search box', () => {
  let container: HTMLElement;
  let handle: MindMapHandle;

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
      handle = mountMindMap(container, {
        document: folded(),
        platform: {
          openTextDocument: async () => null,
          writeClipboard: async () => {},
          dispose() {},
        },
        measureText: (text, fontSize) => text.length * fontSize * 0.6,
      });
    });
  });

  afterEach(async () => {
    await act(async () => handle.dispose());
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  const viewport = () => container.querySelector<HTMLElement>('.map-viewport')!;
  const box = () => container.querySelector<HTMLInputElement>('.search-bar input');
  const count = () => container.querySelector('.search-count')?.textContent;
  const texts = () =>
    [...container.querySelectorAll('.node')].map((n) => n.getAttribute('aria-label'));
  const hits = () =>
    [...container.querySelectorAll('.node.search-hit')].map((n) => n.getAttribute('aria-label'));
  const selected = () => container.querySelector('.node.selected')?.getAttribute('aria-label');
  const key = (target: Element, init: KeyboardEventInit) =>
    act(async () => {
      target.dispatchEvent(
        new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }),
      );
    });
  const type = (input: HTMLInputElement, value: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  const open = async () => {
    viewport().focus();
    await key(viewport(), { key: 'f', ctrlKey: true });
    return box()!;
  };

  it('finds nodes in folded branches and goes back with Esc, the document untouched', async () => {
    const input = await open();
    expect(document.activeElement).toBe(input);
    // The hint line tells the search keys.
    expect(container.querySelector('.key-hint-bar')?.textContent).toContain('検索前に戻す');
    await type(input, 'a1a');
    expect(count()).toBe('1/2');
    expect(selected()).toBe('A1a');
    // The way to the match is open on the map, not in the document.
    expect(texts()).toEqual(expect.arrayContaining(['A', 'A1', 'A1a']));
    expect(texts()).not.toContain('A1a1');
    expect(hits()).toEqual(['A1a']);
    expect(handle.isDirty()).toBe(false);
    await key(input, { key: 'Enter' });
    expect(count()).toBe('2/2');
    expect(selected()).toBe('A1a1');
    await key(input, { key: 'Enter' });
    expect(count()).toBe('1/2');
    await key(input, { key: 'Enter', shiftKey: true });
    expect(selected()).toBe('A1a1');
    await key(input, { key: 'Escape' });
    expect(box()).toBeNull();
    expect(selected()).toBe('root');
    expect(texts()).not.toContain('A1');
    expect(document.activeElement).toBe(viewport());
    expect(handle.isDirty()).toBe(false);
  });

  it('keeps the way open when the search ends on a node, as one undo step', async () => {
    const input = await open();
    await type(input, 'B1a');
    expect(selected()).toBe('B1a');
    await key(input, { key: 'Tab' });
    expect(box()).toBeNull();
    expect(selected()).toBe('B1a');
    expect(texts()).toEqual(expect.arrayContaining(['B', 'B1', 'B1a']));
    expect(handle.isDirty()).toBe(true);
    expect(document.activeElement).toBe(viewport());
    await key(viewport(), { key: 'z', ctrlKey: true });
    expect(texts()).not.toContain('B1');
    expect(handle.isDirty()).toBe(false);
  });

  it('ends on the match when focus goes to the map', async () => {
    const input = await open();
    await type(input, 'A2a');
    await act(async () => viewport().focus());
    expect(box()).toBeNull();
    expect(texts()).toContain('A2a');
    expect(selected()).toBe('A2a');
  });

  it('says when nothing matches, offers the last words again, and Ctrl+F there selects them', async () => {
    let input = await open();
    await type(input, 'nothing');
    expect(count()).toBe('0件');
    expect(selected()).toBe('root');
    await key(input, { key: 'Enter' });
    expect(selected()).toBe('root');
    await key(input, { key: 'Escape' });
    input = await open();
    expect(input.value).toBe('nothing');
    const event = new KeyboardEvent('keydown', {
      key: 'f',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    await act(async () => input.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
    expect(box()).not.toBeNull();
  });

  it('does nothing on Ctrl+F while typing into a node', async () => {
    viewport().focus();
    await key(viewport(), { key: 'F2' });
    const textarea = container.querySelector('textarea')!;
    const event = new KeyboardEvent('keydown', {
      key: 'f',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    await act(async () => textarea.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
    expect(box()).toBeNull();
    expect(container.querySelector('textarea')).not.toBeNull();
  });
});
