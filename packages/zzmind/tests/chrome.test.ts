// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ja } from '../src/i18n/ja';
import { parseIndented } from '../src/core/text-format';
import { keyHints, wheelHints } from '../src/editor/model/hints';
import { shortcutFor } from '../src/editor/model/shortcuts';
import { wheelDelta } from '../src/camera/wheel';
import { mountMindMap } from '../src/editor/mount';
import { aspectOf, DEFAULT_SPACING, spacingForAspect } from '../src/layout/spacing';

describe('one wheel axis for both gaps', () => {
  it('runs from a wide map through the default to a tall one', () => {
    expect(spacingForAspect(0)).toEqual({ hspace: 50, vspace: 0 });
    expect(spacingForAspect(-100)).toEqual({ hspace: 100, vspace: 0 });
    expect(spacingForAspect(100)).toEqual({ hspace: 0, vspace: 100 });
    expect(spacingForAspect(300)).toEqual(spacingForAspect(100));
  });

  it('finds the nearest point for any saved pair', () => {
    expect(aspectOf(DEFAULT_SPACING)).toBe(0);
    expect(aspectOf(spacingForAspect(-40))).toBe(-40);
    expect(aspectOf(spacingForAspect(65))).toBe(65);
    expect(aspectOf({ hspace: 100, vspace: 100 })).toBeGreaterThan(0);
  });

  it('reads Shift+wheel from deltaX and line deltas in pixels', () => {
    expect(wheelDelta({ deltaX: -100, deltaY: 0, deltaMode: 0 })).toBe(-100);
    expect(wheelDelta({ deltaX: 0, deltaY: 3, deltaMode: 1 })).toBe(120);
  });
});

describe('key hints', () => {
  it('opens the key list with ? whatever Shift the layout needs', () => {
    expect(
      shortcutFor({ key: '?', shiftKey: true, ctrlKey: false, metaKey: false, altKey: false }),
    ).toBe('help');
    expect(
      shortcutFor({ key: '?', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false }),
    ).toBe('help');
  });

  it('puts the keys nobody would guess first, and the wheel at the end', () => {
    const keys = keyHints(ja, 'map').map((hint) => hint.keys);
    expect(keys.slice(0, 3)).toEqual(['Z', 'Shift+Z', 'Esc']);
    expect(keys.indexOf('Space')).toBeLessThan(keys.indexOf('Tab'));
    expect(wheelHints(ja).map((hint) => `${hint.keys} ${hint.label}`)).toEqual([
      'ホイール 拡大',
      '+Shift 折り返し',
      '? すべてのキー',
    ]);
    // Space carries Shift+Space in the same item.
    const fold = keyHints(ja, 'map').find((hint) => hint.keys === 'Space');
    expect(fold?.also).toEqual({ keys: 'Shift+Space', label: 'ここだけ' });
  });

  it('explains the wheel first while its modifier is held', () => {
    expect(keyHints(ja, 'shift')[0]?.label).toContain('折り返し');
    expect(keyHints(ja, 'alt')[0]?.label).toContain('縦長');
    expect(keyHints(ja, 'editing')[0]?.keys).toBe('Enter');
  });
});

describe('the minimal editor', () => {
  let container: HTMLElement;
  let dispose: () => void;

  beforeEach(async () => {
    vi.useFakeTimers();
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
        document: { root: parseIndented('root\n\tA\n\t\tA1\n\tB'), sourceName: 'm.txt' },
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
    vi.useRealTimers();
  });

  const viewport = () => container.querySelector<HTMLElement>('.map-viewport')!;
  const hintKeys = () =>
    [...container.querySelectorAll('.hint-keys .hint kbd')].map((k) => k.textContent);
  const key = (type: 'keydown' | 'keyup', init: KeyboardEventInit) =>
    act(async () => {
      viewport().dispatchEvent(
        new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init }),
      );
    });
  const wheel = (init: WheelEventInit) =>
    act(async () => {
      viewport().dispatchEvent(
        new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init }),
      );
    });
  const nodeX = (label: string) =>
    container.querySelector(`.node[aria-label="${label}"]`)?.getAttribute('transform');

  it('shows the map with ≡ and one hint line, without the toolbar and panels', () => {
    expect(container.querySelector('header')).toBeNull();
    expect(container.querySelector('nav')).toBeNull();
    expect(container.querySelector('aside')).toBeNull();
    expect(container.querySelector('.help')).toBeNull();
    expect(container.querySelector('.main-menu-button')).not.toBeNull();
    expect(hintKeys()[0]).toBe('Z');
    expect(container.querySelector('[role=status]')).not.toBeNull();
  });

  it('runs view commands from ≡ and opens the key list with ?', async () => {
    await act(async () => container.querySelector<HTMLButtonElement>('.main-menu-button')!.click());
    const labels = [...container.querySelectorAll('.main-menu-list button')].map(
      (b) => b.querySelector('span')?.textContent,
    );
    expect(labels).toEqual(expect.arrayContaining(['全体表示', 'キー一覧', 'テキストを読み込む…']));
    // No file platform: no save items.
    expect(labels).not.toContain('保存');
    await act(async () =>
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      ),
    );
    expect(container.querySelector('.main-menu-list')).toBeNull();
    expect(document.activeElement).toBe(viewport());

    await key('keydown', { key: '?', shiftKey: true });
    expect(container.querySelector('.shortcut-help')).not.toBeNull();
    await act(async () =>
      container
        .querySelector('.shortcut-help')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    );
    expect(container.querySelector('.shortcut-help')).toBeNull();
  });

  it('switches the hint line to the wheel while Shift or Alt is held', async () => {
    await key('keydown', { key: 'Shift', shiftKey: true });
    expect(hintKeys()[0]).toBe('Z'); // not yet: Shift+Tab should not flash it
    await act(async () => vi.advanceTimersByTime(300));
    expect(hintKeys()[0]).toBe('Shift+ホイール');
    await key('keyup', { key: 'Shift' });
    expect(hintKeys()[0]).toBe('Z');

    const alt = new KeyboardEvent('keydown', {
      key: 'Alt',
      altKey: true,
      bubbles: true,
      cancelable: true,
    });
    await act(async () => viewport().dispatchEvent(alt));
    expect(alt.defaultPrevented).toBe(true); // the browser's menu keeps away
    await act(async () => vi.advanceTimersByTime(300));
    expect(hintKeys()[0]).toBe('Alt+ホイール');
  });

  it('wraps with Shift+wheel and lays the map out taller with Alt+wheel, showing the value', async () => {
    await wheel({ deltaY: 300, shiftKey: true });
    expect(container.querySelector('.adjust-hud')?.textContent).toMatch(/折り返し \d+(\.5)?字/);
    // The wheel stops where the steps end: 13.75 at the narrow end, 35 at the wide end.
    await wheel({ deltaY: 5000, shiftKey: true });
    expect(container.querySelector('.adjust-hud')?.textContent).toContain('折り返し 13.75字');
    await wheel({ deltaY: -10000, shiftKey: true });
    expect(container.querySelector('.adjust-hud')?.textContent).toContain('折り返し 35字');
    await act(async () => vi.advanceTimersByTime(1500));

    const before = nodeX('A1');
    await wheel({ deltaY: -400, altKey: true });
    expect(container.querySelector('.adjust-hud')?.textContent).toContain('縦長');
    expect(nodeX('A1')).not.toBe(before);
    await act(async () => vi.advanceTimersByTime(1500));
    expect(container.querySelector('.adjust-hud')).toBeNull();
  });

  it('selects the root after Shift+Z, and Esc brings back the selection with the view', async () => {
    await key('keydown', { key: 'ArrowRight' });
    await key('keydown', { key: 'ArrowRight' });
    const selected = () => container.querySelector('.node.selected')?.getAttribute('aria-label');
    expect(selected()).toBe('A1');
    await key('keydown', { key: 'Z', shiftKey: true });
    expect(selected()).toBe('root');
    await key('keydown', { key: 'Escape' });
    expect(selected()).toBe('A1');
  });
});

describe('the ≡ menu with files', () => {
  it('hands focus back to the map when a command leaves it nowhere, so keys work on a new map', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    const container = document.createElement('div');
    document.body.append(container);
    let dispose = () => {};
    await act(async () => {
      dispose = mountMindMap(container, {
        document: { root: parseIndented('root\n\tA'), sourceName: 'm.txt' },
        platform: {
          openTextDocument: async () => null,
          writeClipboard: async () => {},
          openDocument: async () => null,
          saveDocument: async () => null,
          // The host's question: focus goes back to the menu item after it; the item then goes.
          confirm: async () => true,
          dispose() {},
        },
        measureText: (text, fontSize) => text.length * fontSize * 0.6,
      }).dispose;
    });
    const viewport = () => container.querySelector<HTMLElement>('.map-viewport')!;
    await act(async () => container.querySelector<HTMLButtonElement>('.main-menu-button')!.click());
    const item = [...container.querySelectorAll<HTMLButtonElement>('.main-menu-list button')].find(
      (button) => button.textContent === '新規',
    )!;
    await act(async () => {
      item.focus();
      item.click();
      // What the browser does after the confirm: focus on the item, which the close removes.
      item.focus();
    });
    expect(document.activeElement).toBe(document.body);
    await act(async () => vi.runOnlyPendingTimers());
    expect(document.activeElement).toBe(viewport());
    expect(container.querySelector('.node.selected')?.getAttribute('aria-label')).toBe(
      '中心テーマ',
    );
    await act(async () => {
      viewport().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
      );
    });
    expect(container.querySelectorAll('.node')).toHaveLength(2);
    await act(async () => dispose());
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
});
