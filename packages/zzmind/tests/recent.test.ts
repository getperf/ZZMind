// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blankDocument } from '../src/editor/file-session';
import { mountMindMap, type MindMapHandle } from '../src/editor/mount';
import type { DraftRecord, OpenedDocument, RecentFile } from '../src/platform/contracts';
import {
  createPathPlatform,
  type PathBridge,
  type PathFile,
  type PathRecent,
} from '../src/platform/path-bridge';

const MAP = '---\nmindmap: 1\n---\n\n- root\n  - A\n';

/** A host's recent list in memory, over files that may be gone. */
function memoryRecent(paths: string[], files: Record<string, string>) {
  const list = [...paths];
  const entries = (): RecentFile[] =>
    list.map((path) => ({
      id: path,
      name: path.split('/').pop()!,
      folder: path.slice(0, path.lastIndexOf('/')),
    }));
  const recent: PathRecent = {
    list: async () => entries(),
    add: vi.fn(async (path: string) => {
      list.splice(0, list.length, path, ...list.filter((p) => p !== path));
      return entries();
    }),
    open: async (path: string): Promise<PathFile | null> => {
      const text = files[path];
      if (text === undefined) {
        list.splice(list.indexOf(path), 1);
        return null;
      }
      return { path, name: path.split('/').pop()!, text, mtime: 1 };
    },
  };
  return { recent, list };
}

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
});

afterEach(async () => {
  await act(async () => cleanups.splice(0).forEach((cleanup) => cleanup()));
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function mount(
  recent: PathRecent,
  start: { file?: OpenedDocument; draft?: DraftRecord } = {},
  write: PathBridge['write'] = async (request) => ({
    path: request.path ?? `/maps/${request.suggestedName}`,
    name: request.suggestedName,
    mtime: 2,
  }),
) {
  const container = document.createElement('div');
  document.body.append(container);
  const bridge: PathBridge = { pickOpen: async () => null, write, recent };
  let handle!: MindMapHandle;
  await act(async () => {
    handle = mountMindMap(container, {
      document: blankDocument(),
      platform: createPathPlatform(document, bridge),
      measureText: (text) => text.length * 10,
      ...start,
    });
    cleanups.push(handle.dispose);
  });
  const startList = () => container.querySelector('.recent-start');
  const startItems = () =>
    [...container.querySelectorAll<HTMLButtonElement>('.recent-start li button')].map(
      (button) => button.querySelector('.recent-name')!.textContent,
    );
  const openMenu = () =>
    act(async () => container.querySelector<HTMLButtonElement>('.main-menu-button')!.click());
  const menuItems = () =>
    [...container.querySelectorAll<HTMLElement>('.main-menu-list > *')].map(
      (item) => item.textContent ?? '-',
    );
  const subRow = () =>
    container.querySelector<HTMLButtonElement>('.main-menu-list .menu-sub > button');
  const openRecentMenu = () => act(async () => subRow()!.click());
  const subItems = () =>
    [...container.querySelectorAll<HTMLButtonElement>('.main-menu-sub-list button')].map(
      (button) => button.textContent,
    );
  const press = (target: Element, init: KeyboardEventInit) =>
    act(async () => {
      target.dispatchEvent(
        new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }),
      );
    });
  const viewport = () => container.querySelector<HTMLElement>('.map-viewport')!;
  const fileName = () => container.querySelector('.file-name')!.textContent;
  return {
    handle,
    container,
    startList,
    startItems,
    openMenu,
    menuItems,
    subRow,
    openRecentMenu,
    subItems,
    press,
    viewport,
    fileName,
  };
}

describe('the recent files at a plain start', () => {
  it('lists them over the blank map, newest first, and opens one with a click', async () => {
    const { recent } = memoryRecent(['/maps/b.md', '/work/a.md'], {
      '/maps/b.md': MAP,
      '/work/a.md': MAP,
    });
    const view = await mount(recent);
    expect(view.startItems()).toEqual(['b.md', 'a.md']);
    expect(view.container.querySelector('.recent-folder')!.textContent).toBe('/maps');
    // The map keeps focus: the first key, an IME's included, is the map's.
    expect(view.startList()!.contains(document.activeElement)).toBe(false);
    await act(async () =>
      view.container.querySelectorAll<HTMLButtonElement>('.recent-start li button')[1]!.click(),
    );
    expect(view.fileName()).toBe('a.md');
    expect(view.startList()).toBeNull();
    // Opened from the list, it goes to the top.
    expect(recent.add).toHaveBeenCalledWith('/work/a.md');
  });

  it('goes with the first change, with Esc, or with ×', async () => {
    const { recent } = memoryRecent(['/maps/b.md'], { '/maps/b.md': MAP });
    const typed = await mount(recent);
    await act(async () => {
      typed.viewport().focus();
      typed.viewport().dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    });
    expect(typed.startList()).toBeNull();

    const escaped = await mount(recent);
    await act(async () =>
      escaped
        .viewport()
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    );
    expect(escaped.startList()).toBeNull();

    const closed = await mount(recent);
    await act(async () =>
      closed.container.querySelector<HTMLButtonElement>('.recent-start header button')!.click(),
    );
    expect(closed.startList()).toBeNull();
  });

  it('is not shown for a start with a file or a draft, nor with nothing used yet', async () => {
    const { recent } = memoryRecent(['/maps/b.md'], { '/maps/b.md': MAP });
    const withFile = await mount(recent, { file: { name: 'c.md', text: MAP, link: null } });
    expect(withFile.startList()).toBeNull();
    const withDraft = await mount(recent, {
      draft: { id: 'd-1', name: '無題.md', text: MAP, updated: 0 },
    });
    expect(withDraft.startList()).toBeNull();
    const empty = await mount(memoryRecent([], {}).recent);
    expect(empty.startList()).toBeNull();
  });

  it('takes a file that is gone off the list and says so, staying on the blank map', async () => {
    const { recent, list } = memoryRecent(['/maps/gone.md', '/maps/b.md'], { '/maps/b.md': MAP });
    const view = await mount(recent);
    await act(async () =>
      view.container.querySelector<HTMLButtonElement>('.recent-start li button')!.click(),
    );
    expect(list).toEqual(['/maps/b.md']);
    expect(view.startItems()).toEqual(['b.md']);
    expect(view.fileName()).toContain('無題.md');
    expect(view.container.textContent).toContain('gone.md が見つからないため、一覧から外しました');
  });
});

describe('the recent files in ≡', () => {
  it('lists them in a submenu, with the folder when two share a name', async () => {
    const { recent } = memoryRecent(['/a/map.md', '/b/map.md', '/b/kpt.md'], {});
    const view = await mount(recent);
    await view.openMenu();
    // One row in ≡, not the files themselves.
    expect(view.menuItems()).toContain('最近使ったファイル▸');
    expect(view.menuItems()).not.toContain('kpt.md');
    expect(view.subRow()!.getAttribute('aria-expanded')).toBe('false');
    await view.openRecentMenu();
    expect(view.subRow()!.getAttribute('aria-expanded')).toBe('true');
    expect(view.subItems()).toEqual(['map.md（/a）', 'map.md（/b）', 'kpt.md']);
    const first = view.container.querySelector('.main-menu-sub-list button')!;
    expect(first.getAttribute('title')).toBe('/a');
    // Opened with a click, its first file has focus.
    expect(document.activeElement).toBe(first);
  });

  it('puts a file on top when it is opened or saved, once for many autosaves', async () => {
    const { recent } = memoryRecent([], {});
    const write = vi.fn<PathBridge['write']>(async (request) => ({
      path: request.path ?? '/maps/new.md',
      name: 'new.md',
      mtime: Date.now(),
    }));
    const view = await mount(recent, {}, write);
    expect(view.startList()).toBeNull();
    // Save as, then changes saved to the same file: the list is written once.
    await act(async () => void (await view.handle.save({ saveAs: true })));
    for (let i = 0; i < 2; i++) {
      await act(async () => {
        view.viewport().focus();
        view.viewport().dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      });
      await act(async () => void (await view.handle.save()));
    }
    expect(write).toHaveBeenCalledTimes(3);
    expect(recent.add).toHaveBeenCalledTimes(1);
    expect(recent.add).toHaveBeenCalledWith('/maps/new.md');
    await view.openMenu();
    await view.openRecentMenu();
    expect(view.subItems()).toContain('new.md');
  });
});

describe('the submenus of ≡ from the keyboard', () => {
  const files = { '/a/one.md': MAP, '/a/two.md': MAP };

  it('opens a recent file with its number without opening the submenu', async () => {
    const { recent } = memoryRecent(['/a/one.md', '/a/two.md'], files);
    const view = await mount(recent);
    await view.openMenu();
    await view.press(document.activeElement!, { key: '2' });
    expect(view.container.querySelector('.main-menu-list')).toBeNull();
    expect(view.fileName()).toContain('two.md');
  });

  it('opens with R or →, moves with ↑↓ inside, and goes back to its row with ← or Esc', async () => {
    const { recent } = memoryRecent(['/a/one.md', '/a/two.md'], files);
    const view = await mount(recent);
    await view.openMenu();
    await view.press(document.activeElement!, { key: 'r' });
    expect(view.subItems()).toEqual(['one.md', 'two.md']);
    expect(document.activeElement?.textContent).toBe('one.md');
    await view.press(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement?.textContent).toBe('two.md');
    // ↓ goes round the submenu only.
    await view.press(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement?.textContent).toBe('one.md');
    await view.press(document.activeElement!, { key: 'Escape' });
    expect(view.subItems()).toEqual([]);
    expect(document.activeElement).toBe(view.subRow());
    // Esc went back to the row; ≡ is still open.
    expect(view.container.querySelector('.main-menu-list')).not.toBeNull();
    await view.press(view.subRow()!, { key: 'ArrowRight' });
    expect(document.activeElement?.textContent).toBe('one.md');
    await view.press(document.activeElement!, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(view.subRow());
    // ↓ from the row moves in ≡ and leaves the submenu closed.
    await view.press(view.subRow()!, { key: 'ArrowDown' });
    expect(view.subItems()).toEqual([]);
    expect(document.activeElement?.closest('.menu-sub')).toBeNull();
  });

  it('opens on hover after a moment, and closes when the pointer moves to a plain row', async () => {
    vi.useFakeTimers();
    try {
      const { recent } = memoryRecent(['/a/one.md'], files);
      const view = await mount(recent);
      await view.openMenu();
      await act(async () => {
        view.subRow()!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      });
      expect(view.subItems()).toEqual([]);
      await act(async () => vi.advanceTimersByTime(200));
      expect(view.subItems()).toEqual(['one.md']);
      // Hover does not take focus from the row the keyboard is on.
      expect(document.activeElement?.closest('.main-menu-sub-list')).toBeNull();
      const plain = view.container.querySelector('.main-menu-list > button')!;
      await act(async () => {
        plain.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      });
      expect(view.subItems()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});
