// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parsePersistent } from '../src/core/persistent-format';
import { parseIndented } from '../src/core/text-format';
import { DEFAULT_SPACING } from '../src/layout/spacing';
import { controlsOf, loadMapFile, settingsOf } from '../src/editor/file-session';
import { mountMindMap } from '../src/editor/mount';
import { EditorStore } from '../src/editor/state';
import { createBrowserPlatform } from '../src/platform/browser';
import {
  FileChangedError,
  type EditorPlatform,
  type FileLink,
  type HostWindows,
  type Question,
  type SaveRequest,
} from '../src/platform/contracts';

const MAP = '---\nmindmap: 1\nhspace: 75\n---\n\n- root\n  - a <!-- mm left fold -->\n    - a1\n';
const link: FileLink = { name: 'map.md' };

describe('reading a picked file', () => {
  it('links a persistent file for saving in place and keeps its settings', () => {
    const loaded = loadMapFile({ name: 'map.md', text: MAP, link });
    expect(loaded.file).toMatchObject({ name: 'map.md', link, settings: { hspace: 75 } });
    expect(loaded.root.children[0]).toMatchObject({ side: 'left', fold: true });
  });

  it.each([
    ['tab text', 'kpt.txt', 'root\n\tchild', 'kpt.md'],
    ['a list without mindmap', 'notes.md', '- root\n  - child\n', 'notes.md'],
    ['a newer version', 'new.md', '---\nmindmap: 9\n---\n- root\n', 'new.md'],
  ])('leaves %s unlinked, so saving asks where', (_name, name, text, saveName) => {
    const loaded = loadMapFile({ name, text, link });
    expect(loaded.file.link).toBeNull();
    expect(loaded.file.name).toBe(saveName);
    expect(loaded.note).not.toBe('');
  });

  it('turns toolbar values into file settings and back, leaving defaults out', () => {
    expect(settingsOf(DEFAULT_SPACING, null, 13.75)).toEqual({});
    expect(settingsOf(DEFAULT_SPACING, 13.75, 13.75)).toEqual({});
    const settings = { hspace: 100, vspace: 50, wrapEm: 16 };
    const controls = controlsOf(settings);
    expect(settingsOf(controls.spacing, controls.wrapEm, 13.75)).toEqual(settings);
  });
});

describe('the store as a file session', () => {
  const store = () => new EditorStore({ root: parseIndented('r\n\ta'), sourceName: 't.txt' });

  it('starts over the history on load and clean against the loaded document', () => {
    const editor = store();
    editor.dispatch({ type: 'add-child', id: '1' });
    editor.load(loadMapFile({ name: 'map.md', text: MAP, link }));
    const state = editor.getSnapshot();
    expect(state.canUndo).toBe(false);
    expect(state.document).toBe(state.saved);
    expect(state.file.revision).toBeGreaterThan(0);
  });

  it('is clean again when undo comes back to the saved document', () => {
    const editor = store();
    editor.dispatch({ type: 'toggle-fold', id: '1' });
    const written = editor.getSnapshot().document;
    editor.markSaved(link, {}, written);
    editor.dispatch({ type: 'add-child', id: '2' });
    expect(editor.getSnapshot().document).not.toBe(editor.getSnapshot().saved);
    editor.undo();
    expect(editor.getSnapshot().document).toBe(editor.getSnapshot().saved);
    expect(editor.getSnapshot().file.link).toBe(link);
  });

  it('marks saved what was written, not edits made during the write', () => {
    const editor = store();
    const written = editor.getSnapshot().document;
    editor.dispatch({ type: 'add-child', id: '1' });
    editor.markSaved(link, {}, written);
    expect(editor.getSnapshot().saved).toBe(written);
    expect(editor.getSnapshot().document).not.toBe(written);
  });

  it('makes a new map with only a root, without a file', () => {
    const editor = store();
    editor.newMap();
    const { document, file } = editor.getSnapshot();
    expect(document.root.children).toEqual([]);
    expect(file.link).toBeNull();
  });
});

describe('the browser adapter', () => {
  /** A file handle in memory, as the File System Access API hands out. */
  function memoryHandle(name: string, text: string) {
    const file = { text, modified: 1 };
    const handle = {
      name,
      getFile: async () =>
        ({ lastModified: file.modified, text: async () => file.text }) as unknown as File,
      createWritable: async () => ({
        write: async (data: string) => {
          file.text = data;
        },
        close: async () => {
          file.modified++;
        },
      }),
      requestPermission: async () => 'granted' as PermissionState,
    };
    return { file, handle };
  }

  afterEach(() => vi.unstubAllGlobals());

  it('opens a linked file and writes back to it, refusing an outside change unless told', async () => {
    const { file, handle } = memoryHandle('map.md', MAP);
    vi.stubGlobal('showOpenFilePicker', async () => [handle]);
    const platform = createBrowserPlatform(document);
    const opened = await platform.openDocument?.();
    expect(opened?.text).toBe(MAP);
    if (!opened?.link) throw new Error('not linked');

    const saved = await platform.saveDocument?.({
      text: 'one',
      link: opened.link,
      suggestedName: 'map.md',
    });
    expect(file.text).toBe('one');
    if (!saved) throw new Error('not saved');

    file.modified = 99; // changed in Obsidian
    await expect(
      platform.saveDocument?.({ text: 'two', link: saved, suggestedName: 'map.md' }),
    ).rejects.toBeInstanceOf(FileChangedError);
    expect(file.text).toBe('one');
    await platform.saveDocument?.({
      text: 'two',
      link: saved,
      suggestedName: 'map.md',
      overwrite: true,
    });
    expect(file.text).toBe('two');
    platform.dispose();
  });

  it('asks where to save without a link, and resolves null when cancelled', async () => {
    const { file, handle } = memoryHandle('new.md', '');
    const picker = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('cancelled', 'AbortError'))
      .mockResolvedValueOnce(handle);
    vi.stubGlobal('showSaveFilePicker', picker);
    const platform = createBrowserPlatform(document);
    const request: SaveRequest = { text: 'map', link: null, suggestedName: 'new.md' };
    await expect(platform.saveDocument?.(request)).resolves.toBeNull();
    await expect(platform.saveDocument?.(request)).resolves.toMatchObject({ name: 'new.md' });
    expect(picker).toHaveBeenLastCalledWith(expect.objectContaining({ suggestedName: 'new.md' }));
    expect(file.text).toBe('map');
    platform.dispose();
  });

  it('downloads where the browser cannot write files', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} });
    const platform = createBrowserPlatform(document);
    const saved = await platform.saveDocument?.({ text: 'm', link: null, suggestedName: 'a.md' });
    expect(saved).toEqual({ name: 'a.md' });
    expect(click).toHaveBeenCalledOnce();
    expect(document.querySelector('a')).toBeNull();
    platform.dispose();
  });
});

describe('the editor with files', () => {
  let container: HTMLElement;
  let dispose: () => void;
  let saves: SaveRequest[];
  let answer: (request: SaveRequest) => Promise<FileLink | null>;
  let ask: ReturnType<typeof vi.fn<(question: Question) => Promise<boolean>>> | null;

  const mountWith = async (platform: EditorPlatform) => {
    container = document.createElement('div');
    document.body.append(container);
    await act(async () => {
      dispose = mountMindMap(container, {
        document: { root: parseIndented('root\n\tchild'), sourceName: 'start.txt' },
        platform,
        measureText: (text, fontSize) => text.length * fontSize * 0.6,
      }).dispose;
    });
  };

  const filePlatform = (): EditorPlatform => ({
    openTextDocument: async () => null,
    writeClipboard: async () => {},
    openDocument: async () => ({ name: 'map.md', text: MAP, link }),
    saveDocument: (request) => {
      saves.push(request);
      return answer(request);
    },
    ...(ask ? { confirm: ask } : {}),
    dispose() {},
  });

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    saves = [];
    answer = async () => link;
    ask = vi.fn<(question: Question) => Promise<boolean>>(async () => false);
    await mountWith(filePlatform());
  });

  afterEach(async () => {
    await act(async () => dispose());
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  /** Runs an item of ≡ (the file commands live there). */
  const menu = async (label: string) => {
    await act(async () => container.querySelector<HTMLButtonElement>('.main-menu-button')!.click());
    const item = [...container.querySelectorAll<HTMLButtonElement>('.main-menu-list button')].find(
      (b) => b.querySelector('.menu-label')?.textContent?.startsWith(label),
    );
    if (!item) throw new Error('menu item missing: ' + label);
    await act(async () => item.click());
  };
  const key = (init: KeyboardEventInit) =>
    act(async () => {
      container
        .querySelector('.map-viewport')!
        .dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
    });
  const save = (as = false) => menu(as ? '名前を付けて保存' : '保存');
  const dirty = () => container.querySelector('.file-dirty') !== null;
  const status = () => container.querySelector('.status')?.textContent;

  it('opens a map with its settings, saves it in place and clears the mark', async () => {
    await menu('開く');
    expect(container.querySelector('.file-name')?.textContent).toBe('map.md');
    expect(container.querySelectorAll('.node')).toHaveLength(2); // a1 is folded
    expect(dirty()).toBe(false);

    await key({ key: 'Tab' });
    await act(async () => {
      container
        .querySelector('textarea')
        ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    await key({ key: ' ' });
    expect(dirty()).toBe(true);

    await save();
    expect(saves).toHaveLength(1);
    expect(saves[0]?.link).toBe(link);
    expect(parsePersistent(saves[0]?.text ?? '').settings).toEqual({ hspace: 75 });
    expect(dirty()).toBe(false);
    expect(status()).toContain('保存しました');
  });

  it('saves a map without a file as a new one, and save-as always asks', async () => {
    await save();
    expect(saves[0]).toMatchObject({ link: null, suggestedName: 'start.md' });
    await save(true);
    expect(saves[1]?.link).toBeNull();
  });

  it('leaves Ctrl+S and Ctrl+O to the host', async () => {
    for (const key of ['s', 'o']) {
      const event = new KeyboardEvent('keydown', {
        key,
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      await act(async () => {
        container.querySelector<HTMLElement>('.map-viewport')!.dispatchEvent(event);
      });
      expect(event.defaultPrevented).toBe(false);
    }
    expect(saves).toHaveLength(0);
    expect(container.querySelector('.file-name')?.textContent).toContain('start');
  });

  it('tells about an outside change and writes over it on the next save', async () => {
    await menu('開く');
    answer = async () => {
      throw new FileChangedError('map.md');
    };
    await save();
    expect(status()).toContain('外で変更されています');
    expect(saves[0]?.overwrite).toBe(false);
    answer = async () => link;
    await save();
    expect(saves[1]?.overwrite).toBe(true);
  });

  it('asks the host before throwing away changes', async () => {
    await key({ key: ' ' });
    await menu('新規');
    expect(ask).toHaveBeenCalledExactlyOnceWith({
      message: '保存していない変更があります。破棄して続けますか？',
      accept: '破棄して続ける',
    });
    expect(container.querySelectorAll('.node')).toHaveLength(1); // still the folded start map
    ask?.mockResolvedValue(true);
    await menu('新規');
    expect(container.querySelector('.file-name')?.textContent).toContain('無題.md');
  });

  it('keeps the map, and says so, when the host cannot ask', async () => {
    await act(async () => dispose());
    document.body.replaceChildren();
    ask = null;
    await mountWith(filePlatform());
    await key({ key: ' ' });
    await menu('新規');
    expect(container.querySelectorAll('.node')).toHaveLength(1);
    expect(status()).toContain('このマップのままにしました');
  });
});

describe('the editor with windows', () => {
  let container: HTMLElement;
  let dispose: () => void;
  let opened: (FileLink | null)[];
  let found: 'here' | 'elsewhere' | null;
  let shown: (FileLink | null)[];
  let confirm: ReturnType<typeof vi.fn<(question: Question) => Promise<boolean>>>;
  const other: FileLink = { name: 'other.md' };

  const mount = async (start: string) => {
    const windows: HostWindows = {
      open: async (to) => void opened.push(to),
      focus: async () => found,
      shows: async (link) => void shown.push(link),
    };
    const platform: EditorPlatform = {
      openTextDocument: async () => null,
      writeClipboard: async () => {},
      openDocument: async () => ({ name: 'other.md', text: MAP, link: other }),
      saveDocument: async () => link,
      windows,
      confirm,
      dispose() {},
    };
    container = document.createElement('div');
    document.body.append(container);
    await act(async () => {
      dispose = mountMindMap(container, {
        document: { root: parseIndented(start), sourceName: '無題.md' },
        platform,
        measureText: (text, fontSize) => text.length * fontSize * 0.6,
      }).dispose;
    });
  };

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    confirm = vi.fn<(question: Question) => Promise<boolean>>(async () => true);
    opened = [];
    found = null;
    shown = [];
  });

  afterEach(async () => {
    await act(async () => dispose());
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  const menu = async (label: string) => {
    await act(async () => container.querySelector<HTMLButtonElement>('.main-menu-button')!.click());
    const item = [...container.querySelectorAll<HTMLButtonElement>('.main-menu-list button')].find(
      (b) => b.querySelector('.menu-label')?.textContent?.startsWith(label),
    );
    if (!item) throw new Error('menu item missing: ' + label);
    await act(async () => item.click());
  };
  const fileName = () => container.querySelector('.file-name')?.textContent;

  it('opens in place over a blank map, and tells the host which file it holds', async () => {
    await mount('中心');
    await menu('開く');
    expect(opened).toEqual([]);
    expect(fileName()).toBe('other.md');
    expect(shown.at(-1)).toBe(other);
  });

  it('sends 新規 and 開く to a new window when the map is not blank, without asking', async () => {
    await mount('root\n\tchild');
    await menu('新規');
    await menu('開く');
    expect(opened).toEqual([null, other]);
    expect(confirm).not.toHaveBeenCalled();
    expect(fileName()).toContain('無題');
    expect(container.querySelectorAll('.node')).toHaveLength(2);
  });

  it('brings forward the window that has the file instead of opening it again', async () => {
    await mount('中心');
    found = 'elsewhere';
    await menu('開く');
    expect(opened).toEqual([]);
    expect(fileName()).toContain('無題');
    found = 'here';
    await menu('開く');
    expect(container.querySelector('.status')?.textContent).toContain(
      'このウィンドウで開いています',
    );
  });

  it('makes a new map in place over a blank one', async () => {
    await mount('中心');
    await menu('新規');
    expect(opened).toEqual([]);
    expect(confirm).not.toHaveBeenCalled();
  });
});
