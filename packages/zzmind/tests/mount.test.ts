// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { parseIndented } from '../src/core/text-format';
import { mountMindMap, type LayoutReport, type MindMapHandle } from '../src/editor/mount';
import { createBrowserPlatform } from '../src/platform/browser';
import { FileChangedError, type EditorPlatform } from '../src/platform/contracts';

const disconnect = vi.fn();
const cleanups: (() => void)[] = [];

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {
        disconnect();
      }
    },
  );
  disconnect.mockClear();
});

afterEach(async () => {
  await act(async () => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
  });
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('mounts independently and releases React, wheel handlers, observers and platform exactly once', async () => {
  const a = document.createElement('div'),
    b = document.createElement('div');
  document.body.append(a, b);
  const makePlatform = (): EditorPlatform => ({
    openTextDocument: async () => null,
    writeClipboard: async () => {},
    dispose: vi.fn(),
  });
  const platformA = makePlatform(),
    platformB = makePlatform();
  const initial = { root: parseIndented('root\n\tchild'), sourceName: 'test.txt' };
  let first: ReturnType<typeof mountMindMap> | undefined;
  let second: ReturnType<typeof mountMindMap> | undefined;

  await act(async () => {
    first = mountMindMap(a, {
      document: initial,
      platform: platformA,
      measureText: (text) => text.length * 10,
    });
    second = mountMindMap(b, {
      document: initial,
      platform: platformB,
      measureText: (text) => text.length * 10,
    });
  });
  if (!first || !second) throw new Error('mount failed');
  const firstMount = first,
    secondMount = second;
  cleanups.push(firstMount.dispose, secondMount.dispose);
  expect(a.querySelectorAll('.node')).toHaveLength(2);
  expect(b.querySelectorAll('.node')).toHaveLength(2);

  await act(async () => {
    a.querySelector('.map-viewport')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }),
    );
  });
  expect(a.querySelectorAll('.node')).toHaveLength(3);
  expect(b.querySelectorAll('.node')).toHaveLength(2);

  const viewport = a.querySelector<HTMLElement>('.map-viewport');
  if (!viewport) throw new Error('viewport missing');
  const removeListener = vi.spyOn(viewport, 'removeEventListener');
  await act(async () => {
    firstMount.dispose();
    firstMount.dispose();
  });
  expect(a.childElementCount).toBe(0);
  expect(platformA.dispose).toHaveBeenCalledTimes(1);
  expect(platformB.dispose).not.toHaveBeenCalled();
  expect(disconnect).toHaveBeenCalledTimes(1);
  expect(removeListener.mock.calls.some(([name]) => name === 'wheel')).toBe(true);
  expect(b.querySelectorAll('.node')).toHaveLength(2);
});

it('browser file selection cancels and disposes without leaving temporary inputs', async () => {
  const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
  const platform = createBrowserPlatform(document);
  const pending = platform.openTextDocument();
  expect(click).toHaveBeenCalledOnce();
  const input = document.querySelector<HTMLInputElement>('input[type=file]');
  if (!input) throw new Error('file input missing');
  input.dispatchEvent(new Event('cancel'));
  await expect(pending).resolves.toBeNull();
  expect(document.querySelector('input')).toBeNull();

  const second = platform.openTextDocument();
  platform.dispose();
  platform.dispose();
  await expect(second).resolves.toBeNull();
  expect(document.querySelector('input')).toBeNull();
  await expect(platform.openTextDocument()).resolves.toBeNull();
});

it('browser adapter reads selected text and resolves only through the host contract', async () => {
  vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
  const platform = createBrowserPlatform(document);
  const pending = platform.openTextDocument();
  const input = document.querySelector<HTMLInputElement>('input[type=file]');
  if (!input) throw new Error('file input missing');
  Object.defineProperty(input, 'files', {
    value: [{ name: 'sample.txt', text: async () => 'root\n\tchild' }],
  });
  input.dispatchEvent(new Event('change'));
  await expect(pending).resolves.toEqual({ name: 'sample.txt', text: 'root\n\tchild' });
  expect(document.querySelector('input')).toBeNull();
  platform.dispose();
});

it('Alt+wheel and Shift+wheel keep zoom and selection, and refit only in the overview', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
  const host = document.createElement('div');
  document.body.append(host);
  const onLayout = vi.fn<(report: LayoutReport) => void>();
  await act(async () => {
    const mounted = mountMindMap(host, {
      document: {
        root: parseIndented(`root
	Todo
		long child text
	KPT
		Keep`),
        sourceName: 'test.txt',
      },
      platform: {
        openTextDocument: async () => null,
        writeClipboard: async () => {},
        dispose: () => {},
      },
      measureText: (text) => text.length * 16,
      onLayout,
    });
    cleanups.push(mounted.dispose);
  });
  const viewport = host.querySelector<HTMLElement>('.map-viewport')!;
  const key = (init: KeyboardEventInit) =>
    act(async () => {
      viewport.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }));
    });
  const wheel = (init: WheelEventInit) =>
    act(async () => {
      viewport.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init }));
    });
  const menu = async (label: string) => {
    await act(async () => host.querySelector<HTMLButtonElement>('.main-menu-button')!.click());
    const item = [...host.querySelectorAll<HTMLButtonElement>('.main-menu-list button')].find(
      (b) => b.querySelector('.menu-label')?.textContent === label,
    );
    if (!item) throw new Error('menu item missing: ' + label);
    await act(async () => item.click());
  };
  const options = () => onLayout.mock.lastCall?.[0].options;
  const scene = () => host.querySelector('.map-scene')?.getAttribute('transform');
  const numbers = (text: string | null | undefined) =>
    text?.match(/-?[0-9]+(?:[.][0-9]+)?(?:e-?[0-9]+)?/g)?.map(Number);
  const zoom = () => numbers(scene())?.[2];
  const selectedPosition = () => {
    const sceneNumbers = numbers(scene());
    const nodeNumbers = numbers(host.querySelector('.node.selected')?.getAttribute('transform'));
    if (!sceneNumbers || !nodeNumbers) throw new Error('position missing');
    return {
      x: sceneNumbers[0]! + nodeNumbers[0]! * sceneNumbers[2]!,
      y: sceneNumbers[1]! + nodeNumbers[1]! * sceneNumbers[2]!,
    };
  };
  // Select a non-root node through keyboard navigation, at 100%.
  await key({ key: 'ArrowRight' });
  await menu('等倍');
  const beforePosition = selectedPosition();
  const beforeZoom = zoom();
  const before = options();
  // Alt+wheel rolled away lays the map out taller: wider vertical gaps.
  await wheel({ deltaY: -300, altKey: true });
  expect(options()?.vgap).not.toBe(before?.vgap);
  expect(selectedPosition().x).toBeCloseTo(beforePosition.x);
  expect(selectedPosition().y).toBeCloseTo(beforePosition.y);
  expect(zoom()).toBe(beforeZoom);
  // Shift+wheel changes the wrap width.
  await wheel({ deltaY: 1000, shiftKey: true });
  expect(options()?.wrapEm).not.toBe(before?.wrapEm);
  expect(selectedPosition().x).toBeCloseTo(beforePosition.x);
  expect(zoom()).toBe(beforeZoom);
  const beforeFit = scene();
  await key({ key: 'Z', shiftKey: true });
  expect(scene()).not.toBe(beforeFit);
  // In the overview, a step fits the relaid map again instead of keeping the zoom.
  // The small map fits at the 100% cap either way, so compare with a fresh overview instead.
  await wheel({ deltaY: 300, altKey: true });
  const refitted = scene();
  await key({ key: 'Z', shiftKey: true });
  expect(scene()).toBe(refitted);
  // Out of the overview (a zoom), a step keeps the zoom.
  await wheel({ deltaY: 300, ctrlKey: true });
  const zoomed = zoom();
  expect(zoomed).not.toBe(beforeZoom);
  await wheel({ deltaY: -300, altKey: true });
  expect(zoom()).toBe(zoomed);
  // Esc goes back to the view before the latest fit; it is not the document undo.
  const beforeBranch = scene();
  await key({ key: 'z' });
  expect(scene()).not.toBe(beforeBranch);
  await key({ key: 'Escape' });
  expect(scene()).toBe(beforeBranch);
  expect(zoom()).toBe(zoomed);
});

it('draws with the product profile and reports layout metrics to the host', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const onLayout = vi.fn<(report: LayoutReport) => void>();
  let mounted: MindMapHandle | undefined;
  await act(async () => {
    mounted = mountMindMap(host, {
      document: { root: parseIndented('root\n\tTodo\n\t\tchild'), sourceName: 'test.txt' },
      platform: {
        openTextDocument: async () => null,
        writeClipboard: async () => {},
        dispose() {},
      },
      measureText: (text) => text.length * 10,
      onLayout,
    });
  });
  if (!mounted) throw new Error('mount failed');
  const handle = mounted;
  cleanups.push(handle.dispose);
  expect(onLayout.mock.lastCall?.[0]).toMatchObject({
    profile: { id: 'xmind8' },
    options: { align: 'bottom' },
    metrics: { nodes: 3, singleChildPairs: 1 },
  });
  expect(host.querySelectorAll('.underline')).toHaveLength(2);
});

it('starts on a host file with its settings', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const platform: EditorPlatform = {
    openTextDocument: async () => null,
    writeClipboard: async () => {},
    openDocument: async () => null,
    saveDocument: async () => null,
    dispose: vi.fn(),
  };
  const text = '---\nmindmap: 1\nhspace: 75\n---\n\n- 中心\n  - 枝 <!-- mm left -->\n';
  let handle: MindMapHandle | undefined;
  await act(async () => {
    handle = mountMindMap(container, {
      document: { root: parseIndented('unused'), sourceName: 'unused.txt' },
      platform,
      measureText: (value) => value.length * 10,
      file: { name: 'map.md', text, link: { name: 'map.md' } },
    });
  });
  cleanups.push(() => handle?.dispose());

  expect(container.querySelector('.file-name')?.textContent).toContain('map.md');
  expect(
    [...container.querySelectorAll('.node')].map((node) => node.getAttribute('aria-label')),
  ).toEqual(expect.arrayContaining(['中心', '枝']));
  expect(container.querySelector('aside')).toBeNull();
});

it('lets the host follow unsaved changes and save them without asking', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const link = { name: 'map.md' };
  const saveDocument = vi.fn<NonNullable<EditorPlatform['saveDocument']>>(async () => link);
  const platform: EditorPlatform = {
    openTextDocument: async () => null,
    writeClipboard: async () => {},
    openDocument: async () => null,
    saveDocument,
    dispose: vi.fn(),
  };
  let handle: MindMapHandle | undefined;
  await act(async () => {
    handle = mountMindMap(container, {
      document: { root: parseIndented('root'), sourceName: 'test.txt' },
      platform,
      measureText: (text) => text.length * 10,
      file: { name: 'map.md', text: '---\nmindmap: 1\n---\n- root\n  - child\n', link },
    });
  });
  if (!handle) throw new Error('mount failed');
  const mounted = handle;
  cleanups.push(mounted.dispose);
  const changed = vi.fn();
  mounted.onChange(changed);
  const addChild = () =>
    act(async () => {
      container
        .querySelector('.map-viewport')
        ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    });

  expect(mounted.isDirty()).toBe(false);
  expect(await mounted.save()).toBe('clean');
  expect(saveDocument).not.toHaveBeenCalled();

  await addChild();
  expect(mounted.isDirty()).toBe(true);
  expect(changed).toHaveBeenCalled();
  let outcome: string | undefined;
  await act(async () => {
    outcome = await mounted.save();
  });
  expect(outcome).toBe('saved');
  expect(saveDocument).toHaveBeenLastCalledWith(
    expect.objectContaining({ link, overwrite: false }),
  );
  expect(mounted.isDirty()).toBe(false);

  // A file changed outside stops the saves until the user decides; nothing is written over it.
  saveDocument.mockRejectedValueOnce(new FileChangedError('map.md'));
  await addChild();
  await act(async () => {
    outcome = await mounted.save();
  });
  expect(outcome).toBe('changed');
  saveDocument.mockClear();
  await addChild();
  await act(async () => {
    outcome = await mounted.save();
  });
  expect(outcome).toBe('changed');
  expect(saveDocument).not.toHaveBeenCalled();
  // Save as still asks for a place.
  await act(async () => {
    outcome = await mounted.save({ saveAs: true });
  });
  expect(outcome).toBe('saved');
  expect(saveDocument).toHaveBeenLastCalledWith(expect.objectContaining({ link: null }));
});

it('reports a map without a file instead of asking where to save it', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const saveDocument = vi.fn<NonNullable<EditorPlatform['saveDocument']>>(async () => null);
  let handle: MindMapHandle | undefined;
  await act(async () => {
    handle = mountMindMap(container, {
      document: { root: parseIndented('root'), sourceName: 'test.txt' },
      platform: {
        openTextDocument: async () => null,
        writeClipboard: async () => {},
        openDocument: async () => null,
        saveDocument,
        dispose: vi.fn(),
      },
      measureText: (text) => text.length * 10,
    });
  });
  if (!handle) throw new Error('mount failed');
  const mounted = handle;
  cleanups.push(mounted.dispose);
  await act(async () => {
    container
      .querySelector('.map-viewport')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
  });
  expect(mounted.isDirty()).toBe(true);
  expect(await mounted.save()).toBe('nolink');
  expect(saveDocument).not.toHaveBeenCalled();
  let outcome: string | undefined;
  await act(async () => {
    outcome = await mounted.save({ saveAs: true });
  });
  expect(outcome).toBe('cancelled');
});

it('leaves opening and copying to a host bound to one file, and makes 新規 a file there', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const link = { name: '無題のマップ.md' };
  const createDocument = vi.fn(async () => ({
    name: '無題のマップ.md',
    text: '---\nmindmap: 1\n---\n- 新しい中心\n',
    link,
  }));
  let handle: MindMapHandle | undefined;
  await act(async () => {
    handle = mountMindMap(container, {
      document: { root: parseIndented('root'), sourceName: 'test.txt' },
      platform: {
        openTextDocument: async () => null,
        writeClipboard: async () => {},
        saveDocument: async () => link,
        createDocument,
        boundToFile: true,
        dispose: vi.fn(),
      },
      measureText: (text) => text.length * 10,
    });
  });
  if (!handle) throw new Error('mount failed');
  cleanups.push(handle.dispose);
  const menuItems = () =>
    [...container.querySelectorAll<HTMLButtonElement>('.main-menu-list button')].filter((b) =>
      b.querySelector('span'),
    );
  await act(async () => container.querySelector<HTMLButtonElement>('.main-menu-button')!.click());
  const labels = menuItems().map((b) => b.querySelector('span')?.textContent);
  expect(labels).toEqual(expect.arrayContaining(['新規', '保存']));
  expect(labels).not.toContain('開く…');
  expect(labels).not.toContain('名前を付けて保存…');

  await act(async () => {
    menuItems()
      .find((b) => b.querySelector('span')?.textContent === '新規')!
      .click();
  });
  expect(createDocument).toHaveBeenCalledOnce();
  expect(container.querySelector('.node[aria-label="新しい中心"]')).not.toBeNull();
});

it('shows a new name when the host renames the open file, and still saves to it', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const link = { name: 'old.md' };
  const saveDocument = vi.fn<NonNullable<EditorPlatform['saveDocument']>>(async () => ({
    name: 'new.md',
  }));
  let handle: MindMapHandle | undefined;
  await act(async () => {
    handle = mountMindMap(container, {
      document: { root: parseIndented('root'), sourceName: 'test.txt' },
      platform: {
        openTextDocument: async () => null,
        writeClipboard: async () => {},
        saveDocument,
        dispose: vi.fn(),
      },
      measureText: (text) => text.length * 10,
      file: { name: 'old.md', text: '---\nmindmap: 1\n---\n- root\n', link },
    });
  });
  if (!handle) throw new Error('mount failed');
  const mounted = handle;
  cleanups.push(mounted.dispose);
  expect(container.querySelector('.file-name')?.textContent).toContain('old.md');
  await act(async () => mounted.setFileName('new.md'));
  expect(container.querySelector('.file-name')?.textContent).toContain('new.md');
  expect(mounted.isDirty()).toBe(false);
  await act(async () => {
    await mounted.save({ saveAs: false });
  });
  expect(saveDocument).not.toHaveBeenCalled();
  await act(async () => {
    container
      .querySelector('.map-viewport')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
  });
  await act(async () => {
    await mounted.save();
  });
  expect(saveDocument).toHaveBeenLastCalledWith(expect.objectContaining({ link }));
});
