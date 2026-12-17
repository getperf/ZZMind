// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ja } from '../src/i18n/ja';
import { parseIndented } from '../src/core/text-format';
import { helpGroups } from '../src/editor/model/hints';
import { fileKeyHint, fileShortcutFor } from '../src/editor/model/shortcuts';
import { mountMindMap } from '../src/editor/mount';
import type { EditorPlatform, SaveRequest } from '../src/platform/contracts';

const key = (k: string, mods: { shift?: boolean; ctrl?: boolean; alt?: boolean } = {}) => ({
  key: k,
  shiftKey: mods.shift ?? false,
  ctrlKey: mods.ctrl ?? false,
  metaKey: false,
  altKey: mods.alt ?? false,
});

describe('file key table', () => {
  it('maps Ctrl+N, O, S and Ctrl+Shift+S, and nothing without Ctrl or with Alt', () => {
    expect(fileShortcutFor(key('n', { ctrl: true }))).toBe('new');
    expect(fileShortcutFor(key('o', { ctrl: true }))).toBe('open');
    expect(fileShortcutFor(key('s', { ctrl: true }))).toBe('save');
    expect(fileShortcutFor(key('S', { ctrl: true, shift: true }))).toBe('save-as');
    // Caps Lock gives "S" without Shift: still a plain save.
    expect(fileShortcutFor(key('S', { ctrl: true }))).toBe('save');
    expect(fileShortcutFor(key('s'))).toBeUndefined();
    expect(fileShortcutFor(key('s', { ctrl: true, alt: true }))).toBeUndefined();
    expect(fileKeyHint('save-as')).toBe('Ctrl+Shift+S');
  });

  it('lists the file keys and the menu keys in the key list only when they work', () => {
    expect(helpGroups(ja).map((group) => group.title)).not.toContain('ファイルとメニュー');
    const group = helpGroups(ja, { files: ['new', 'save'], menu: true }).find(
      (item) => item.title === 'ファイルとメニュー',
    );
    expect(group?.hints.map((hint) => hint.keys)).toEqual([
      'Ctrl+N',
      'Ctrl+S',
      'Alt / F10',
      '頭文字',
    ]);
  });
});

describe('file keys and the ≡ access keys in the editor', () => {
  let container: HTMLElement;
  let dispose: () => void;
  let saves: SaveRequest[];
  let opens: number;

  async function mount(extra: Partial<EditorPlatform> = {}, autoFocus = false) {
    container = document.createElement('div');
    document.body.append(container);
    const platform: EditorPlatform = {
      openTextDocument: async () => null,
      writeClipboard: async () => {},
      openDocument: async () => {
        opens += 1;
        return null;
      },
      saveDocument: async (request) => {
        saves.push(request);
        return { name: 'm.md' };
      },
      fileKeys: true,
      dispose() {},
      ...extra,
    };
    await act(async () => {
      dispose = mountMindMap(container, {
        document: { root: parseIndented('root\n\tA'), sourceName: 'm.txt' },
        platform,
        measureText: (text, fontSize) => text.length * fontSize * 0.6,
        autoFocus,
      }).dispose;
    });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    saves = [];
    opens = 0;
  });

  afterEach(async () => {
    await act(async () => dispose());
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const viewport = () => container.querySelector<HTMLElement>('.map-viewport')!;
  const textarea = () => container.querySelector<HTMLTextAreaElement>('textarea.inline-editor');
  const menu = () => container.querySelector('.main-menu-list');
  const labels = () =>
    [...container.querySelectorAll('.main-menu-list button')].map((b) => b.textContent);
  const press = (
    target: Element,
    type: 'keydown' | 'keyup',
    init: KeyboardEventInit,
  ): Promise<KeyboardEvent> =>
    act(async () => {
      const event = new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init });
      target.dispatchEvent(event);
      return event;
    });
  const tapAlt = async (target: Element = viewport()) => {
    await press(target, 'keydown', { key: 'Alt', altKey: true });
    await press(target, 'keyup', { key: 'Alt' });
  };

  it('saves with Ctrl+S and asks where for Ctrl+Shift+S, and shows the keys in ≡', async () => {
    await mount();
    const event = await press(viewport(), 'keydown', { key: 's', ctrlKey: true });
    expect(event.defaultPrevented).toBe(true);
    await act(async () => vi.runOnlyPendingTimers());
    expect(saves).toHaveLength(1);
    // The map has no file yet: the host asks where.
    expect(saves[0]!.link).toBeNull();
    await press(viewport(), 'keydown', { key: 'S', ctrlKey: true, shiftKey: true });
    expect(saves).toHaveLength(2);
    expect(saves[1]!.link).toBeNull();
    await press(viewport(), 'keydown', { key: 'o', ctrlKey: true });
    expect(opens).toBe(1);
    await act(async () => container.querySelector<HTMLButtonElement>('.main-menu-button')!.click());
    expect(labels().slice(0, 4)).toEqual([
      '新規Ctrl+N',
      '開く…Ctrl+O',
      '保存Ctrl+S',
      '名前を付けて保存…Ctrl+Shift+S',
    ]);
  });

  it('keeps what is being typed when Ctrl+S saves during an edit', async () => {
    await mount();
    await press(viewport(), 'keydown', { key: 'Tab' });
    const input = textarea()!;
    expect(input).not.toBeNull();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
        input,
        'typed',
      );
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await press(input, 'keydown', { key: 's', ctrlKey: true });
    expect(textarea()).toBeNull();
    expect(saves).toHaveLength(1);
    expect(saves[0]!.text).toContain('typed');
  });

  it('leaves the keys alone in a host that keeps them, and no 名前を付けて保存 when bound', async () => {
    await mount({ fileKeys: false, boundToFile: true });
    const event = await press(viewport(), 'keydown', { key: 's', ctrlKey: true });
    expect(event.defaultPrevented).toBe(false);
    expect(saves).toHaveLength(0);
    await act(async () => container.querySelector<HTMLButtonElement>('.main-menu-button')!.click());
    expect(labels()).toContain('保存');
    expect(labels().some((label) => label?.startsWith('名前を付けて保存'))).toBe(false);
  });

  it('opens ≡ with Alt alone, shows the access keys and runs one with its letter', async () => {
    await mount();
    await tapAlt();
    expect(menu()).not.toBeNull();
    expect(labels()).toContain('開く…(O)Ctrl+O');
    await press(document.activeElement!, 'keydown', { key: 'o' });
    expect(menu()).toBeNull();
    expect(opens).toBe(1);
    await act(async () => vi.runOnlyPendingTimers());
    expect(document.activeElement).toBe(viewport());
  });

  it('closes ≡ with Alt again, and opens and closes it with F10', async () => {
    await mount();
    await tapAlt();
    expect(menu()).not.toBeNull();
    await tapAlt(document.activeElement!);
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(viewport());
    await press(viewport(), 'keydown', { key: 'F10' });
    expect(menu()).not.toBeNull();
    await press(document.activeElement!, 'keydown', { key: 'F10' });
    expect(menu()).toBeNull();
  });

  it('does not show access keys when ≡ is opened with the mouse', async () => {
    await mount();
    await act(async () => container.querySelector<HTMLButtonElement>('.main-menu-button')!.click());
    expect(labels()).toContain('開く…Ctrl+O');
  });

  it('leaves ≡ shut after Alt with another key, the wheel, a long hold or a lost focus', async () => {
    await mount();
    // Alt+↑ reorders.
    await press(viewport(), 'keydown', { key: 'Alt', altKey: true });
    await press(viewport(), 'keydown', { key: 'ArrowUp', altKey: true });
    await press(viewport(), 'keyup', { key: 'Alt' });
    expect(menu()).toBeNull();
    // Alt+wheel sets the gaps.
    await press(viewport(), 'keydown', { key: 'Alt', altKey: true });
    await act(async () => {
      viewport().dispatchEvent(
        new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 100, altKey: true }),
      );
    });
    await press(viewport(), 'keyup', { key: 'Alt' });
    expect(menu()).toBeNull();
    // Held until its hint shows: letting go only hides the hint.
    await press(viewport(), 'keydown', { key: 'Alt', altKey: true });
    await act(async () => vi.advanceTimersByTime(300));
    await press(viewport(), 'keyup', { key: 'Alt' });
    expect(menu()).toBeNull();
    // Alt+Tab to another window.
    await press(viewport(), 'keydown', { key: 'Alt', altKey: true });
    await act(async () => window.dispatchEvent(new Event('blur')));
    await press(viewport(), 'keyup', { key: 'Alt' });
    expect(menu()).toBeNull();
  });

  it('does not open ≡ from Alt or F10 while typing into a node', async () => {
    await mount();
    await press(viewport(), 'keydown', { key: 'Tab' });
    await tapAlt(textarea()!);
    await press(textarea()!, 'keydown', { key: 'F10' });
    expect(menu()).toBeNull();
    expect(textarea()).not.toBeNull();
  });

  it('focuses the map at start when the host asks, so the first key works without a click', async () => {
    await mount({}, true);
    expect(document.activeElement).toBe(viewport());
    await press(viewport(), 'keydown', { key: 'Tab' });
    expect(textarea()).not.toBeNull();
  });

  it('leaves focus where it is without autoFocus (an Obsidian view)', async () => {
    await mount();
    expect(document.activeElement).toBe(document.body);
  });
});
