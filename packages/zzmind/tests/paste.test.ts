// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findNode, flatten, type MindMapNode } from '../src/core/document';
import {
  exportBranch,
  exportBranchHtml,
  parseIndented,
  parseOutline,
} from '../src/core/text-format';
import { mapClipboard, writeBranch } from '../src/editor/clipboard';
import { mountMindMap } from '../src/editor/mount';
import { EditorStore } from '../src/editor/state';

/** The tree as nested [text, children] for comparison, ids and sides left out. */
type Shape = [string, Shape[]] | string;
const shape = (node: MindMapNode): Shape =>
  node.children.length ? [node.text, node.children.map(shape)] : node.text;
const outline = (text: string) => parseOutline(text).map(shape);

const expected: Shape[] = [['A', [['B', ['C']], 'D']], 'E'];

describe('parseOutline', () => {
  it.each([
    ['tabs', 'A\n\tB\n\t\tC\n\tD\nE'],
    ['two spaces', 'A\n  B\n    C\n  D\nE'],
    ['four spaces', 'A\n    B\n        C\n    D\nE'],
    ['tabs and spaces mixed', 'A\n    B\n\t\tC\n\tD\nE'],
    ['full-width spaces', 'A\n　B\n　　C\n　D\nE'],
    ['NBSP from a web page', 'A\n  B\n    C\n  D\nE'],
    ['Markdown bullets', '- A\n    - B\n        * C\n    + D\n- E'],
    ['task boxes and dots', '- [ ] A\n  - [x] B\n    - C\n  • D\n- E'],
    ['CRLF, BOM, blank lines and trailing blanks', '﻿A  \r\n\r\n\tB\r\n\t\tC\r\n\tD \r\nE\r\n'],
    ['CR only', 'A\r\tB\r\t\tC\r\tD\rE'],
  ])('reads %s', (_, text) => {
    expect(outline(text)).toEqual(expected);
  });

  it('makes a skipped level a child of the line before', () => {
    expect(outline('A\n\t\t\tB\n\tC')).toEqual([['A', ['B', 'C']]]);
  });

  it('joins a line that comes back between two levels to the shallower parent', () => {
    expect(outline('A\n    B\n  C')).toEqual([['A', ['B', 'C']]]);
  });

  it('keeps an indented first line at the top', () => {
    expect(outline('\t\tA\n\t\t\tB\n\tC')).toEqual([['A', ['B']], 'C']);
  });

  it('reads a single line as one node and nothing as no nodes', () => {
    expect(outline('only')).toEqual(['only']);
    expect(outline(' \n\t\n')).toEqual([]);
  });

  it('keeps Japanese dots, numbers, headings and a bare dash as text', () => {
    expect(outline('・A\n1. B\n# C\n-\n-D')).toEqual(['・A', '1. B', '# C', '-', '-D']);
  });

  it('continues a bullet on the deeper line without a marker, as the Markdown export writes it', () => {
    const root = parseIndented('root\n\tA\n\t\tB');
    root.children[0]!.text = 'A\nsecond line';
    const pasted = parseOutline(exportBranch(root, true));
    expect(pasted.map(shape)).toEqual([['root', [['A\nsecond line', ['B']]]]]);
  });

  it('does not join plain lines without bullets', () => {
    expect(outline('A\n\tB')).toEqual([['A', ['B']]]);
  });
});

const store = () =>
  new EditorStore({ root: parseIndented('root\n\tR\n\t\tr1\n\tL'), sourceName: 'paste.txt' });

describe('paste-branches', () => {
  it('adds branches at the end of the children, opens the parent and selects the first', () => {
    const editor = store();
    editor.dispatch({ type: 'toggle-fold', id: '2' });
    editor.dispatch({ type: 'paste-branches', id: '2', branches: parseOutline('x\n\ty\nz') });
    const { document, selectedId } = editor.getSnapshot();
    const r = findNode(document.root, '2')!.node;
    expect(shape(r)).toEqual(['R', ['r1', ['x', ['y']], 'z']]);
    expect(r.fold).toBeFalsy();
    expect(findNode(document.root, selectedId)!.node.text).toBe('x');
    expect(new Set(flatten(document.root).map((node) => node.id)).size).toBe(7);
  });

  it('is one history entry, and an empty paste is none', () => {
    const editor = store();
    editor.dispatch({ type: 'paste-branches', id: '1', branches: [] });
    expect(editor.getSnapshot().canUndo).toBe(false);
    editor.dispatch({ type: 'paste-branches', id: '1', branches: parseOutline('a\n\tb\nc') });
    editor.undo();
    expect(shape(editor.getSnapshot().document.root)).toEqual(['root', [['R', ['r1']], 'L']]);
    expect(editor.getSnapshot().canUndo).toBe(false);
  });

  it('spreads main branches over the emptier side first', () => {
    const editor = store();
    editor.dispatch({ type: 'paste-branches', id: '1', branches: parseOutline('a\nb\nc') });
    const sides = editor.getSnapshot().document.root.children.map((node) => node.side);
    // R right, L left; then a right, b left, c right.
    expect(sides).toEqual(['right', 'left', 'right', 'left', 'right']);
  });
});

describe('map clipboard events', () => {
  const event = (map: EventTarget, target: EventTarget, text = '') => {
    const data = new Map([['text/plain', text]]);
    let prevented = false;
    return {
      target,
      currentTarget: map,
      clipboardData: {
        getData: (type: string) => data.get(type) ?? '',
        setData: (type: string, value: string) => void data.set(type, value),
      },
      preventDefault: () => void (prevented = true),
      data,
      prevented: () => prevented,
    } as const;
  };

  it('pastes into the selection and copies the selected branch as tab text', () => {
    const editor = store();
    editor.select('2');
    const map = new EventTarget();
    const handlers = mapClipboard(editor, () => false);
    const copy = event(map, map);
    handlers.onCopy(copy);
    expect(copy.data.get('text/plain')).toBe('R\n\tr1');
    expect(copy.prevented()).toBe(true);
    editor.select('4');
    handlers.onPaste(event(map, map, copy.data.get('text/plain')));
    const l = findNode(editor.getSnapshot().document.root, '4')!.node;
    expect(shape(l)).toEqual(['L', [['R', ['r1']]]]);
  });

  it('cuts the selected branch as tab text in one history entry, and never the root', () => {
    const editor = store();
    editor.select('2');
    const map = new EventTarget();
    const handlers = mapClipboard(editor, () => false);
    const cut = event(map, map);
    handlers.onCut(cut);
    expect(cut.data.get('text/plain')).toBe('R\n\tr1');
    expect(cut.prevented()).toBe(true);
    expect(findNode(editor.getSnapshot().document.root, '2')).toBeUndefined();
    editor.undo();
    expect(findNode(editor.getSnapshot().document.root, '2')).toBeDefined();
    expect(editor.getSnapshot().canUndo).toBe(false);

    const root = editor.getSnapshot().document.root;
    editor.select(root.id);
    const atRoot = event(map, map);
    handlers.onCut(atRoot);
    expect(atRoot.prevented()).toBe(false);
    expect(atRoot.data.get('text/plain')).toBe('');
    expect(editor.getSnapshot().document.root.children.length).toBe(root.children.length);
  });

  it('leaves text boxes and drags to the browser', () => {
    const editor = store();
    const map = new EventTarget();
    const box = document.createElement('div');
    box.innerHTML = '<textarea></textarea>';
    const inBox = event(map, box.firstElementChild!, 'a\nb');
    mapClipboard(editor, () => false).onPaste(inBox);
    const dragging = event(map, map, 'a\nb');
    mapClipboard(editor, () => true).onPaste(dragging);
    expect(inBox.prevented() || dragging.prevented()).toBe(false);
    expect(editor.getSnapshot().canUndo).toBe(false);
  });
});

describe('pasting into the mounted map', () => {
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
    container = document.createElement('div');
    document.body.append(container);
    await act(async () => {
      dispose = mountMindMap(container, {
        document: { root: parseIndented('root\n\tR'), sourceName: 'paste.txt' },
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

  const paste = async (target: Element, text: string) => {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: { getData: () => text, setData() {} },
    });
    await act(async () => void target.dispatchEvent(event));
    return event;
  };
  const nodes = () => container.querySelectorAll('.map-viewport [data-id]').length;

  it('adds the pasted outline on the map, and leaves the text box paste alone', async () => {
    const viewport = container.querySelector<HTMLElement>('.map-viewport')!;
    const before = nodes();
    expect((await paste(viewport, '- a\n  - b\n- c')).defaultPrevented).toBe(true);
    expect(nodes()).toBe(before + 3);
    expect(viewport.textContent).toContain('b');
    // Focus left on ≡ still pastes into the map, and hands it focus.
    const button = container.querySelector('button')!;
    expect((await paste(button, 'd')).defaultPrevented).toBe(true);
    expect(nodes()).toBe(before + 4);
    expect(document.activeElement).toBe(viewport);
    // The inline text box keeps its own paste.
    await act(async () => {
      viewport.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
    });
    const box = container.querySelector('textarea.inline-editor')!;
    expect((await paste(box, 'x\ny')).defaultPrevented).toBe(false);
    expect(nodes()).toBe(before + 4);
  });

  it('takes a paste aimed at body while focus is on the map, as Obsidian aims it', async () => {
    const viewport = container.querySelector<HTMLElement>('.map-viewport')!;
    const before = nodes();
    const late = vi.fn();
    window.addEventListener('paste', late);
    try {
      viewport.focus();
      const event = await paste(document.body, '- a\n  - b');
      expect(event.defaultPrevented).toBe(true);
      expect(nodes()).toBe(before + 2);
      // The host's own window listener sees it handled (Obsidian checks defaultPrevented).
      expect(late.mock.calls[0]?.[0].defaultPrevented).toBe(true);
      // Aimed inside, it is handled once, by the editor's own handler.
      await paste(viewport, 'c');
      expect(nodes()).toBe(before + 3);
      // Focus outside the editor: the page's paste is not taken.
      viewport.blur();
      expect((await paste(document.body, 'd')).defaultPrevented).toBe(false);
      expect(nodes()).toBe(before + 3);
    } finally {
      window.removeEventListener('paste', late);
    }
  });

  it('copies on Ctrl+C aimed at body while focus is on the map', async () => {
    const viewport = container.querySelector<HTMLElement>('.map-viewport')!;
    viewport.focus();
    const data = new Map<string, string>();
    const event = new Event('copy', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: { getData: () => '', setData: (type: string, text: string) => data.set(type, text) },
    });
    await act(async () => void document.body.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
    expect(data.get('text/plain')).toBe('root\n\tR');
  });
});

describe('copy from the map menu', () => {
  const branch = () => {
    const root = parseIndented('KPT\n\tKeep\n\t\t朝に計画\n\tProblem');
    root.children[1]!.text = 'a < b & c\n二行目';
    return root;
  };
  const fake = () => ({
    writeText: vi.fn(async (_: string) => {}),
    write: vi.fn(async (_: ClipboardItem[]) => {}),
  });

  it('writes nested lists as HTML, escaping text and joining lines with <br>', () => {
    expect(exportBranchHtml(branch())).toBe(
      '<ul><li>KPT<ul><li>Keep<ul><li>朝に計画</li></ul></li>' +
        '<li>a &lt; b &amp; c<br>二行目</li></ul></li></ul>',
    );
  });

  it('writes the same tab text as Ctrl+C for 枝をコピー', async () => {
    const clipboard = fake();
    await writeBranch(branch(), 'plain', clipboard);
    expect(clipboard.writeText).toHaveBeenCalledWith(exportBranch(branch()));
    expect(clipboard.write).not.toHaveBeenCalled();
  });

  it('writes Markdown text and HTML together for Markdownとしてコピー', async () => {
    const items: Record<string, Blob>[] = [];
    vi.stubGlobal(
      'ClipboardItem',
      class {
        constructor(data: Record<string, Blob>) {
          items.push(data);
        }
      },
    );
    try {
      const clipboard = fake();
      await writeBranch(branch(), 'markdown', clipboard);
      expect(clipboard.write).toHaveBeenCalledTimes(1);
      const [item] = items;
      expect(await item!['text/plain']!.text()).toBe(exportBranch(branch(), true));
      expect(await item!['text/html']!.text()).toBe(exportBranchHtml(branch()));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('falls back to the Markdown text without ClipboardItem', async () => {
    vi.stubGlobal('ClipboardItem', undefined);
    try {
      const clipboard = fake();
      await writeBranch(branch(), 'markdown', clipboard);
      expect(clipboard.writeText).toHaveBeenCalledWith(exportBranch(branch(), true));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
