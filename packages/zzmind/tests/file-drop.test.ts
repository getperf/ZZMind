// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blankDocument } from '../src/editor/file-session';
import { mountMindMap } from '../src/editor/mount';
import {
  createPathPlatform,
  type PathBridge,
  type PathDrops,
  type PathWindows,
} from '../src/platform/path-bridge';

const MAP = '---\nmindmap: 1\n---\n\n- root\n  - A\n';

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

/** A window that takes drops from a test, over files in memory. */
async function mount(files: Record<string, string>, windows?: PathWindows) {
  let handler: ((paths: string[]) => void) | null = null;
  const drops: PathDrops = {
    listen(next) {
      handler = next;
      return () => {
        handler = null;
      };
    },
    open: vi.fn(async (path: string) => {
      const text = files[path];
      if (text === undefined) return null;
      return { path, name: path.split('/').pop()!, text, mtime: 1 };
    }),
  };
  const bridge: PathBridge = {
    pickOpen: async () => null,
    write: async () => null,
    drops,
    ...(windows ? { windows } : {}),
  };
  const container = document.createElement('div');
  document.body.append(container);
  await act(async () => {
    const handle = mountMindMap(container, {
      document: blankDocument(),
      platform: createPathPlatform(document, bridge),
      measureText: (text) => text.length * 10,
    });
    cleanups.push(handle.dispose);
  });
  return {
    drops,
    drop: (paths: string[]) => act(async () => handler?.(paths)),
    listening: () => handler !== null,
    status: () => container.querySelector('.status')?.textContent,
    fileName: () => container.querySelector('.file-name')?.textContent,
  };
}

describe('a file dropped from outside', () => {
  it('opens one map file in a blank window', async () => {
    const view = await mount({ '/vault/a.md': MAP });
    await view.drop(['/vault/a.md']);
    expect(view.drops.open).toHaveBeenCalledWith('/vault/a.md');
    expect(view.fileName()).toContain('a.md');
  });

  it('refuses several files at once, opening none', async () => {
    const view = await mount({ '/vault/a.md': MAP, '/vault/b.md': MAP });
    await view.drop(['/vault/a.md', '/vault/b.md']);
    expect(view.drops.open).not.toHaveBeenCalled();
    expect(view.status()).toContain('一度に開けるファイルは1つです（2 個');
  });

  it('refuses a file 開く would not offer', async () => {
    const view = await mount({ '/pics/a.png': '' });
    await view.drop(['C:\\pics\\a.png']);
    expect(view.drops.open).not.toHaveBeenCalled();
    expect(view.status()).toContain('a.png は開けません');
  });

  it('says so when the file is not there', async () => {
    const view = await mount({});
    await view.drop(['/vault/gone.md']);
    expect(view.status()).toBe('gone.md が見つかりません');
  });

  it('goes to the window that already holds it, or to a new one', async () => {
    const windows: PathWindows = {
      open: vi.fn(async () => {}),
      focus: vi.fn(async (path: string) => (path === '/vault/held.md' ? 'elsewhere' : null)),
      shows: async () => {},
    };
    const files = { '/vault/a.md': MAP, '/vault/held.md': MAP, '/vault/c.md': MAP };
    const view = await mount(files, windows);
    await view.drop(['/vault/a.md']);
    expect(view.fileName()).toContain('a.md');
    await view.drop(['/vault/held.md']);
    expect(windows.open).not.toHaveBeenCalled();
    // This window holds a map now: another file is not put in its place.
    await view.drop(['/vault/c.md']);
    expect(windows.open).toHaveBeenCalledWith('/vault/c.md');
    expect(view.fileName()).toContain('a.md');
  });

  it('stops listening when the editor goes', async () => {
    const view = await mount({});
    expect(view.listening()).toBe(true);
    await act(async () => cleanups.splice(0).forEach((cleanup) => cleanup()));
    expect(view.listening()).toBe(false);
  });
});
