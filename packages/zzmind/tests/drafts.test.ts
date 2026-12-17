// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ja } from '../src/i18n/ja';
import { parsePersistent } from '../src/core/persistent-format';
import { leftoverToOpen, saveBeforeClose, titleOf, type CloseChoice } from '../src/editor/autosave';
import { DRAFT_HEARTBEAT, DRAFT_STALE, leftoverDrafts, newDraftId } from '../src/editor/drafts';
import { blankDocument } from '../src/editor/file-session';
import { mountMindMap, type MindMapHandle } from '../src/editor/mount';
import { createBrowserPlatform } from '../src/platform/browser';
import type { DraftRecord, DraftStore, EditorPlatform, FileLink } from '../src/platform/contracts';
import { createLocalDrafts } from '../src/platform/local-drafts';

/** A draft folder in memory, as a host keeps one. */
function memoryDrafts(initial: DraftRecord[] = []) {
  const drafts = new Map(initial.map((draft) => [draft.id, draft]));
  const store: DraftStore = {
    list: async () => [...drafts.values()],
    write: vi.fn(async (draft) => void drafts.set(draft.id, { ...draft, updated: Date.now() })),
    touch: vi.fn(async (id) => {
      const draft = drafts.get(id);
      if (draft) drafts.set(id, { ...draft, updated: Date.now() });
    }),
    remove: vi.fn(async (id) => void drafts.delete(id)),
  };
  return { store, drafts };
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
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function mount(
  drafts: DraftStore,
  saveDocument: NonNullable<EditorPlatform['saveDocument']> = async () => null,
  draft?: DraftRecord,
) {
  const container = document.createElement('div');
  document.body.append(container);
  let handle: MindMapHandle | undefined;
  await act(async () => {
    handle = mountMindMap(container, {
      document: blankDocument(),
      platform: {
        openTextDocument: async () => null,
        writeClipboard: async () => {},
        openDocument: async () => null,
        saveDocument,
        drafts,
        dispose: vi.fn(),
      },
      measureText: (text) => text.length * 10,
      ...(draft ? { draft } : {}),
    });
  });
  if (!handle) throw new Error('mount failed');
  const mounted = handle;
  cleanups.push(mounted.dispose);
  const KEYS: Record<string, KeyboardEventInit> = {
    child: { key: 'Tab' },
    undo: { key: 'z', ctrlKey: true },
  };
  const press = (action: string) =>
    act(async () => {
      container
        .querySelector('.map-viewport')
        ?.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...KEYS[action] }));
    });
  const addChild = () => press('child');
  const save = async (options = {}) => {
    let outcome: string | undefined;
    await act(async () => {
      outcome = await mounted.save(options);
    });
    return outcome;
  };
  return { container, mounted, addChild, press, save };
}

describe('a map without a file', () => {
  it('is kept as a draft from its first change, and the draft goes once it is saved', async () => {
    const { store, drafts } = memoryDrafts();
    const link: FileLink = { name: 'kept.md' };
    const saveDocument = vi.fn(async () => link);
    const { mounted, addChild, save, container } = await mount(store, saveDocument);

    expect(await save()).toBe('clean');
    expect(store.write).not.toHaveBeenCalled();
    await addChild();
    expect(await save()).toBe('nolink');
    expect(saveDocument).not.toHaveBeenCalled();
    expect(drafts.size).toBe(1);
    const [draft] = [...drafts.values()];
    expect(draft?.name).toBe('無題.md');
    expect(parsePersistent(draft!.text).root.children).toHaveLength(1);
    expect(container.querySelector('.file-name')?.textContent).toContain('無題.md');

    // The next change goes to the same draft.
    await addChild();
    expect(await save()).toBe('nolink');
    const [next] = [...drafts.values()];
    expect(next?.id).toBe(draft?.id);
    expect(next?.text).not.toBe(draft?.text);

    expect(await save({ saveAs: true })).toBe('saved');
    expect(drafts.size).toBe(0);
    expect(mounted.isDirty()).toBe(false);
  });

  it('throws its draft away when the user closes without saving', async () => {
    const { store, drafts } = memoryDrafts();
    const { mounted, addChild } = await mount(store);
    await addChild();
    const ask = vi.fn(async (): Promise<CloseChoice> => 'discard');
    let close: boolean | undefined;
    await act(async () => {
      close = await saveBeforeClose(mounted, ask);
    });
    expect(ask).toHaveBeenCalledWith('nolink');
    expect(close).toBe(true);
    expect(drafts.size).toBe(0);
  });

  it('stays open, draft and all, when the close is cancelled', async () => {
    const { store, drafts } = memoryDrafts();
    const { mounted, addChild } = await mount(store);
    await addChild();
    let close: boolean | undefined;
    await act(async () => {
      close = await saveBeforeClose(mounted, async () => 'cancel');
    });
    expect(close).toBe(false);
    expect(drafts.size).toBe(1);
    expect(mounted.isDirty()).toBe(true);
  });

  it('drops the draft once undo brings the map back to where it started', async () => {
    const { store, drafts } = memoryDrafts();
    const { addChild, press, save } = await mount(store);
    await addChild();
    await save();
    expect(drafts.size).toBe(1);
    await press('undo');
    expect(await save()).toBe('clean');
    expect(drafts.size).toBe(0);
  });

  it('touches its draft while it is open, so other windows leave it alone', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { store } = memoryDrafts();
    const { addChild, save } = await mount(store);
    await addChild();
    await save();
    await act(async () => vi.advanceTimersByTime(DRAFT_HEARTBEAT));
    expect(store.touch).toHaveBeenCalledOnce();
  });
});

describe('a draft left over', () => {
  const left = (
    id: string,
    minutes: number,
    text = '---\nmindmap: 1\n---\n- 残った\n  - 枝\n',
  ) => ({
    id,
    name: '無題.md',
    text,
    updated: Date.now() - minutes * 60_000,
  });

  it('is offered newest first, leaving out drafts another window still touches', async () => {
    const { store } = memoryDrafts([left('old', 30), left('new', 5), left('open', 0)]);
    const found = await leftoverDrafts(store);
    expect(found.map((draft) => draft.id)).toEqual(['new', 'old']);
    expect(DRAFT_STALE).toBeGreaterThan(DRAFT_HEARTBEAT * 2);
  });

  it('opens, is thrown away, or waits as the user answers', async () => {
    const { store, drafts } = memoryDrafts([left('a', 10), left('b', 20)]);
    const ask = vi.fn(async () => 'later' as const);
    expect(await leftoverToOpen(store, ask)).toBeUndefined();
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ name: '無題.md' }), 1);
    expect(drafts.size).toBe(2);
    expect(await leftoverToOpen(store, async () => 'discard')).toBeUndefined();
    expect([...drafts.keys()]).toEqual(['b']);
    expect((await leftoverToOpen(store, async () => 'open'))?.id).toBe('b');
  });

  it('opens unsaved, and keeps writing to the same draft', async () => {
    const draft = left('20261119-101500-abcde', 10);
    const { store, drafts } = memoryDrafts([draft]);
    const { mounted, container, addChild, save } = await mount(store, undefined, draft);
    expect(
      [...container.querySelectorAll('.node')].map((node) => node.getAttribute('aria-label')),
    ).toEqual(expect.arrayContaining(['残った', '枝']));
    expect(mounted.isDirty()).toBe(true);
    expect(container.textContent).toContain('保存されていなかった');
    await addChild();
    expect(await save()).toBe('nolink');
    expect([...drafts.keys()]).toEqual([draft.id]);
  });
});

describe('the hosts around it', () => {
  it('names drafts so they sort by time and are safe as file names', () => {
    const id = newDraftId(new Date(2026, 10, 19, 15, 30, 12));
    expect(id).toMatch(/^20261119-153012-[a-z0-9]{1,5}$/);
  });

  it('titles the window with the name, the ● and whether it is only a draft', () => {
    expect(titleOf(ja, { name: '無題.md', dirty: true, linked: false })).toBe(
      '● 無題.md（下書き） - ZZMind',
    );
    expect(titleOf(ja, { name: 'map.md', dirty: false, linked: true })).toBe('map.md - ZZMind');
  });

  it('keeps drafts in localStorage in the browser', async () => {
    const store = createLocalDrafts(window)!;
    await store.write({ id: 'x-1', name: 'a.md', text: 'text' });
    localStorage.setItem('mindmap-draft:broken', '{');
    localStorage.setItem('other', 'kept');
    const [draft] = await store.list();
    expect(draft).toMatchObject({ id: 'x-1', name: 'a.md', text: 'text' });
    await store.remove('x-1');
    expect(await store.list()).toEqual([]);
    expect(localStorage.getItem('other')).toBe('kept');
  });

  it('never prompts or downloads from an autosave in the browser', async () => {
    const platform = createBrowserPlatform(document);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click');
    expect(
      await platform.saveDocument!({
        text: 't',
        link: { name: 'downloaded.md' },
        suggestedName: 'downloaded.md',
        auto: true,
      }),
    ).toBeNull();
    expect(click).not.toHaveBeenCalled();
    platform.dispose();
  });
});
