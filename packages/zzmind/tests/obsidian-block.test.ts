// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { excerptMap, findNode, pickedBranches, type MindMapNode } from '../src/core/document';
import {
  BLOCK_LANGUAGE,
  fenceBlock,
  parseBlock,
  parsePersistent,
  serializeBlock,
} from '../src/core/persistent-format';
import { writeMapBlock } from '../src/editor/clipboard';
import { mountMapViewer } from '../src/viewer/mount-viewer';
import { startPlan, viewerHeight, VIEWER_HEIGHT } from '../src/viewer/MapViewer';

/** The tree without IDs, which are numbered afresh on every read. */
interface Shape {
  text: string;
  side?: string;
  fold?: boolean;
  highlight?: boolean;
  children: Shape[];
}
const shape = (node: MindMapNode): Shape => ({
  text: node.text,
  ...(node.side ? { side: node.side } : {}),
  ...(node.fold ? { fold: true } : {}),
  ...(node.highlight ? { highlight: true } : {}),
  children: node.children.map(shape),
});

const review = (): MindMapNode =>
  parsePersistent(
    [
      '---',
      'mindmap: 1',
      '---',
      '',
      '- 振り返り',
      '  - Keep <!-- mm right -->',
      '    - 朝の計画が効いた',
      '  - Problem <!-- mm left hl -->',
      '    - 割り込みが多い',
      '  - Try <!-- mm right -->',
      '    - 午前は通知を切る <!-- mm fold -->',
      '      - 例外は障害対応',
      '',
    ].join('\n'),
  ).root;

const idOf = (root: MindMapNode, text: string): string => {
  const visit = (node: MindMapNode): MindMapNode | undefined =>
    node.text === text ? node : node.children.map(visit).find(Boolean);
  const found = visit(root);
  if (!found) throw new Error(text);
  return found.id;
};

describe('code block format', () => {
  it('writes the version and settings on the first line and reads them back', () => {
    const root = review();
    const text = serializeBlock(root, { wrapEm: 18.75, hspace: 75 });
    expect(text.split('\n')[0]).toBe('<!-- mindmap 1 hspace=75 wrapEm=18.75 -->');
    const block = parseBlock(text);
    expect(block.version).toBe(1);
    expect(block.settings).toEqual({ hspace: 75, wrapEm: 18.75 });
    expect(shape(block.root)).toEqual(shape(root));
  });

  it('leaves default settings out of the header', () => {
    expect(serializeBlock(review(), {}).split('\n')[0]).toBe('<!-- mindmap 1 -->');
  });

  it('reads a plain bullet list without a header as an import', () => {
    const block = parseBlock('- 中心\n  - A <!-- mm left -->\n  - B\n  - C\n');
    expect(block.version).toBeUndefined();
    expect(block.settings).toEqual({});
    expect(shape(block.root)).toEqual({
      text: '中心',
      children: [
        { text: 'A', side: 'right', children: [] },
        { text: 'B', side: 'left', children: [] },
        { text: 'C', side: 'right', children: [] },
      ],
    });
  });

  it('skips unknown keys and out-of-range values, and shows a newer version', () => {
    const block = parseBlock('<!-- mindmap 9 wrapEm=0 vspace=40 color=red -->\n- 中心\n');
    expect(block.version).toBe(9);
    expect(block.settings).toEqual({ vspace: 40 });
  });

  it('reads a height asked for by hand, within bounds', () => {
    expect(parseBlock('<!-- mindmap 1 height=600 -->\n- 中心\n').height).toBe(600);
    expect(parseBlock('<!-- mindmap 1 height=10 -->\n- 中心\n').height).toBeUndefined();
    expect(parseBlock('<!-- mindmap 1 wrapEm=25 -->\n- 中心\n').height).toBeUndefined();
    // The copy never writes it.
    expect(serializeBlock(review(), {})).not.toContain('height');
  });

  it('refuses two roots, as a file does', () => {
    expect(() => parseBlock('<!-- mindmap 1 -->\n- A\n- B\n')).toThrow(
      expect.objectContaining({ problem: 'one-root', line: 3 }),
    );
  });

  it('fences longer than any run of backticks in the text', () => {
    expect(fenceBlock('- a')).toBe(`\`\`\`${BLOCK_LANGUAGE}\n- a\n\`\`\`\n`);
    const fenced = fenceBlock('- ````code````');
    expect(fenced.startsWith('`````zzmind\n')).toBe(true);
    expect(fenced.endsWith('\n`````\n')).toBe(true);
  });
});

describe('one root for the copy', () => {
  it('makes a single branch its own root, without a side', () => {
    const root = review();
    const keep = findNode(root, idOf(root, 'Keep'))!.node;
    expect(shape(excerptMap(root, [keep]))).toEqual({
      text: 'Keep',
      children: [{ text: '朝の計画が効いた', children: [] }],
    });
  });

  it('hangs several branches under a copy of the root', () => {
    const root = review();
    const branches = pickedBranches(root, [idOf(root, 'Problem'), idOf(root, 'Try')]);
    const excerpt = excerptMap(root, branches);
    expect(shape(excerpt)).toEqual({
      text: '振り返り',
      children: [
        {
          text: 'Problem',
          side: 'left',
          highlight: true,
          children: [{ text: '割り込みが多い', children: [] }],
        },
        {
          text: 'Try',
          side: 'right',
          children: [
            {
              text: '午前は通知を切る',
              fold: true,
              children: [{ text: '例外は障害対応', children: [] }],
            },
          ],
        },
      ],
    });
    // The source map is untouched.
    expect(root.children).toHaveLength(3);
    // What is written reads back as one map, so Tauri opens it too.
    expect(shape(parseBlock(serializeBlock(excerpt, {})).root)).toEqual(shape(excerpt));
  });

  it('drops the side of a deeper branch and carries emphasis from an ancestor', () => {
    const root = review();
    const branches = pickedBranches(root, [
      idOf(root, '朝の計画が効いた'),
      idOf(root, '割り込みが多い'),
    ]);
    const excerpt = excerptMap(root, branches);
    expect(excerpt.children.map((node) => [node.text, node.side, !!node.highlight])).toEqual([
      ['朝の計画が効いた', undefined, false],
      ['割り込みが多い', undefined, true],
    ]);
    const read = parseBlock(serializeBlock(excerpt, {})).root;
    expect(read.children.map((node) => node.side)).toEqual(['right', 'left']);
  });

  it('writes the fenced block as plain text', async () => {
    const root = review();
    const writeText = vi.fn(async () => {});
    await writeMapBlock(root, [root.children[0]!], { wrapEm: 35 }, { writeText });
    expect(writeText).toHaveBeenCalledWith(
      '```zzmind\n<!-- mindmap 1 wrapEm=35 -->\n- Keep\n  - 朝の計画が効いた\n```\n',
    );
  });
});

describe('view-only map', () => {
  const cleanups: (() => void)[] = [];
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(300);
  });
  afterEach(async () => {
    await act(async () => cleanups.splice(0).forEach((cleanup) => cleanup()));
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const mount = async (
    text: string,
    extra: Omit<Parameters<typeof mountMapViewer>[1], 'text' | 'measureText'> = {},
  ) => {
    const container = document.createElement('div');
    document.body.append(container);
    await act(async () => {
      const handle = mountMapViewer(container, {
        text,
        measureText: (value) => value.length * 10,
        ...extra,
      });
      cleanups.push(() => handle.dispose());
    });
    return container;
  };

  const laidOut = (width: number, height: number) => ({
    bounds: { x: 0, y: 0, width, height },
  });

  it('starts on the whole map, as tall as it is when it fits the width', () => {
    expect(startPlan(laidOut(1136, 600), 600).height).toBe(332);
    // The 100-node map seen in Obsidian: 2743×989 in a 604px wide note. Fitting the width
    // makes it short; the host's larger bound does not make it taller.
    expect(startPlan(laidOut(2743, 989), 604, { maxHeight: 700 }).height).toBe(238);
    expect(startPlan(laidOut(800, 4000), 604, { maxHeight: 700 }).height).toBe(700);
    expect(startPlan(laidOut(800, 4000), 604).height).toBe(VIEWER_HEIGHT.max);
  });

  it('keeps a height asked for', () => {
    expect(startPlan(laidOut(2743, 989), 604, { height: 300 }).height).toBe(300);
  });

  it('keeps the height within its bounds', () => {
    expect(viewerHeight({ x: 0, y: 0, width: 100, height: 10 }, 600)).toBe(VIEWER_HEIGHT.min);
    expect(viewerHeight({ x: 0, y: 0, width: 100, height: 5000 }, 600)).toBe(VIEWER_HEIGHT.max);
    expect(viewerHeight({ x: 0, y: 0, width: 1136, height: 600 }, 600)).toBe(332);
  });

  const key = async (target: Element, init: KeyboardEventInit) => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    await act(async () => target.dispatchEvent(event));
    return event;
  };
  const drawn = (container: Element) =>
    [...container.querySelectorAll('.node')].map((node) => node.getAttribute('aria-label'));

  it('draws the block, folds without changing anything else, and leaves the wheel to the page', async () => {
    const container = await mount(serializeBlock(review(), {}));
    // `午前は通知を切る` is folded in the block: its child is not drawn.
    expect(container.querySelectorAll('.node')).toHaveLength(7);
    // Nothing is selected until the map is used.
    expect(container.querySelector('.selected')).toBeNull();
    const fold = container.querySelector('.node[aria-label="午前は通知を切る"] .fold')!;
    await act(async () => fold.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(container.querySelectorAll('.node')).toHaveLength(8);
    // No editing at all: no text box and no menu.
    expect(container.querySelector('textarea')).toBeNull();
    expect(container.querySelector('.map-context-menu')).toBeNull();

    const viewport = container.querySelector<HTMLElement>('.map-viewport')!;
    await act(async () => viewport.blur());
    const plain = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true });
    viewport.dispatchEvent(plain);
    expect(plain.defaultPrevented).toBe(false);
    const zoom = new WheelEvent('wheel', {
      deltaY: 100,
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    await act(async () => viewport.dispatchEvent(zoom));
    expect(zoom.defaultPrevented).toBe(true);
  });

  it('takes the view keys of the editor and none of its edits', async () => {
    const container = await mount(serializeBlock(review(), {}));
    const viewport = container.querySelector<HTMLElement>('.map-viewport')!;
    await act(async () => viewport.focus());
    const selected = () => container.querySelector('.node.selected')?.getAttribute('aria-label');
    expect(selected()).toBe('振り返り');

    // Arrows move on screen: Problem is on the left, Keep and Try on the right.
    await key(viewport, { key: 'ArrowLeft' });
    expect(selected()).toBe('Problem');
    // Space folds, 0 opens everything below.
    await key(viewport, { key: ' ' });
    expect(drawn(container)).not.toContain('割り込みが多い');
    await key(viewport, { key: 'Home' });
    expect(selected()).toBe('振り返り');
    await key(viewport, { key: '0' });
    expect(drawn(container)).toEqual(expect.arrayContaining(['割り込みが多い', '例外は障害対応']));
    // 1: one level below the root, the rest folded.
    await key(viewport, { key: '1' });
    expect(drawn(container)).toEqual(['振り返り', 'Keep', 'Problem', 'Try']);

    // Edit keys do nothing: no node added, none deleted, no text box.
    for (const name of ['Tab', 'Enter', 'Delete', 'F2']) {
      const event = await key(viewport, { key: name });
      expect(event.defaultPrevented).toBe(false);
    }
    await key(viewport, { key: 'b', ctrlKey: true });
    expect(drawn(container)).toEqual(['振り返り', 'Keep', 'Problem', 'Try']);
    expect(container.querySelector('textarea')).toBeNull();
    expect(container.querySelector('.highlight')?.getAttribute('aria-label')).toBe('Problem');

    // ? lists the view keys only.
    await key(viewport, { key: '?', shiftKey: true });
    const help = container.querySelector('.shortcut-help')!;
    expect(help.textContent).toContain('枝に合わせる');
    expect(help.textContent).not.toContain('子追加');
    expect(help.textContent).not.toContain('並べ替え');
  });

  it('lets Esc bring back the view, then leave the map', async () => {
    const container = await mount(serializeBlock(review(), {}));
    const viewport = container.querySelector<HTMLElement>('.map-viewport')!;
    await act(async () => viewport.focus());
    await key(viewport, { key: 'ArrowRight' });
    await key(viewport, { key: 'z' });
    const escape = await key(viewport, { key: 'Escape' });
    expect(escape.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(viewport);
    await key(viewport, { key: 'Escape' });
    expect(document.activeElement).not.toBe(viewport);
  });

  it('opens a larger view with Enter or the button, from what is shown now', async () => {
    const opened: string[][] = [];
    const container = await mount(serializeBlock(review(), {}), {
      onExpand: (state) => opened.push(state.root.children.map((node) => node.text)),
    });
    const viewport = container.querySelector<HTMLElement>('.map-viewport')!;
    await act(async () => viewport.focus());
    await key(viewport, { key: 'ArrowLeft' });
    await key(viewport, { key: ' ' });
    const enter = await key(viewport, { key: 'Enter' });
    expect(enter.defaultPrevented).toBe(true);
    const button = container.querySelector<HTMLButtonElement>('.viewer-expand')!;
    await act(async () => button.click());
    expect(opened).toHaveLength(2);
    // Without a host to open it, there is no button and Enter does nothing.
    const plain = await mount(serializeBlock(review(), {}));
    expect(plain.querySelector('.viewer-expand')).toBeNull();
  });

  it('starts a larger view from the state handed over, filling its container', async () => {
    const root = review();
    root.children[1]!.fold = true;
    const container = await mount(serializeBlock(review(), {}), {
      fill: true,
      initial: { root, spacing: { hspace: 50, vspace: 0, overrides: {} }, wrapEm: 25 },
      autoFocus: true,
    });
    expect(container.querySelector('.mindmap-viewer.fill')).not.toBeNull();
    expect(drawn(container)).not.toContain('割り込みが多い');
    expect(document.activeElement).toBe(container.querySelector('.map-viewport'));
  });

  it('lets go through the host when Esc has nothing to bring back', async () => {
    const onLeave = vi.fn();
    const container = await mount(serializeBlock(review(), {}), { onLeave });
    const viewport = container.querySelector<HTMLElement>('.map-viewport')!;
    await act(async () => viewport.focus());
    await key(viewport, { key: 'Escape' });
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('throws on text that is no map, before drawing', async () => {
    const container = document.createElement('div');
    expect(() =>
      mountMapViewer(container, { text: 'ただの文', measureText: (value) => value.length }),
    ).toThrow();
    expect(container.childElementCount).toBe(0);
  });
});
