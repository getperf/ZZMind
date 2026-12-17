// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseIndented } from '../src/core/text-format';
import { helpGroups, keyHints, viewerHelpGroups } from '../src/editor/model/hints';
import { actionLabel, SHORTCUTS } from '../src/editor/model/shortcuts';
import { mountMindMap, type MindMapHandle } from '../src/editor/mount';
import { en } from '../src/i18n/en';
import { ja } from '../src/i18n/ja';
import { DEFAULT_APP_SETTINGS, type AppSettings } from '../src/settings/app-settings';
import { openSettingsDialog } from '../src/settings/settings-dialog';

/** A value that serves as any argument: a date, a count, a name. */
const sample = Object.assign(new Date(0), { toString: () => 'x' });

/** Every string a dictionary holds, functions called with sample values. */
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value === 'function') return [String(value(sample, sample, sample, sample))];
  if (value && typeof value === 'object') return Object.values(value).flatMap(strings);
  return [];
}

const JAPANESE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

describe('the dictionaries', () => {
  it('give English for every word, apart from the language names', () => {
    const left = strings(en).filter((text) => JAPANESE.test(text));
    expect(left).toEqual(['日本語']);
  });

  it('give one label per action, shared by the key list and the menus', () => {
    for (const { action } of SHORTCUTS) {
      expect(actionLabel(en, action)).not.toBe('');
      expect(actionLabel(ja, action)).not.toBe(actionLabel(en, action));
    }
    expect(actionLabel(en, 'expand-1')).toBe('Open 1 level');
    expect(actionLabel(en, 'expand-3')).toBe('Open 3 levels');
    expect(actionLabel(en, 'expand-all')).toBe('Open all below');
  });

  it('word the hints and the key lists in the language given', () => {
    const words = [
      ...keyHints(en, 'map'),
      ...helpGroups(en, { files: ['new', 'save'], menu: true, settings: true }).flatMap((group) => [
        { keys: group.title, label: '' },
        ...group.hints,
      ]),
      ...viewerHelpGroups(en, { expand: true }).flatMap((group) => group.hints),
    ].flatMap((hint) => [hint.keys, hint.label]);
    expect(words.filter((text) => JAPANESE.test(text))).toEqual([]);
  });
});

describe('the editor in English', () => {
  let container: HTMLElement;
  let handle: MindMapHandle;

  async function mount(appSettings: AppSettings, languages?: readonly string[]) {
    container = document.createElement('div');
    document.body.append(container);
    await act(async () => {
      handle = mountMindMap(container, {
        document: { root: parseIndented('root\n\tA\n\tB'), sourceName: 'm.txt' },
        platform: {
          openTextDocument: async () => null,
          writeClipboard: async () => {},
          settings: { open() {} },
          dispose() {},
        },
        measureText: (text, fontSize) => text.length * fontSize * 0.6,
        appSettings,
        ...(languages ? { languages } : {}),
      });
    });
  }

  const menuLabels = async () => {
    await act(async () => container.querySelector<HTMLButtonElement>('.main-menu-button')!.click());
    const labels = [...container.querySelectorAll('.main-menu-list button')].map(
      (button) => button.querySelector('span')?.textContent,
    );
    await act(async () => container.querySelector<HTMLButtonElement>('.main-menu-button')!.click());
    return labels;
  };
  const hints = () =>
    [...container.querySelectorAll('.hint-keys .hint')].map((hint) => hint.textContent ?? '');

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
    await act(async () => handle.dispose());
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  it('shows ≡ and the hint line in the chosen language', async () => {
    await mount({ ...DEFAULT_APP_SETTINGS, language: 'en' });
    expect(await menuLabels()).toEqual(
      expect.arrayContaining(['Import text…', 'Show all', 'Settings…', 'Keys']),
    );
    expect(hints()).toEqual(expect.arrayContaining(['Z Fit branch', 'Shift+Z All']));
    expect(container.querySelector('.main-menu-button')?.getAttribute('aria-label')).toBe('Menu');
  });

  it('follows the host for 自動, and switches at once without a remount', async () => {
    await mount(DEFAULT_APP_SETTINGS, ['en-US']);
    expect(await menuLabels()).toContain('Show all');
    const map = container.querySelector('.map-viewport');
    await act(async () => handle.setAppSettings({ ...DEFAULT_APP_SETTINGS, language: 'ja' }));
    expect(await menuLabels()).toContain('全体表示');
    expect(hints()).toEqual(expect.arrayContaining(['Z 枝に合わせる']));
    expect(container.querySelector('.map-viewport')).toBe(map);
  });

  it('gives a new node the words of the language shown then; the map keeps its old words', async () => {
    await mount({ ...DEFAULT_APP_SETTINGS, language: 'en' });
    const viewport = container.querySelector<HTMLElement>('.map-viewport')!;
    const addChild = () =>
      act(async () => {
        viewport.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
        );
      });
    await addChild();
    expect(container.querySelector('textarea')?.value).toBe('New node');
    await act(async () =>
      container
        .querySelector('textarea')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
    );
    await act(async () => handle.setAppSettings({ ...DEFAULT_APP_SETTINGS, language: 'ja' }));
    const labels = [...container.querySelectorAll('.node')].map((n) =>
      n.getAttribute('aria-label'),
    );
    expect(labels).toContain('New node');
  });
});

describe('the settings screen in another language', () => {
  afterEach(() => document.body.replaceChildren());

  it('draws itself again in the language just chosen, keeping focus on the row', () => {
    const changes: AppSettings[] = [];
    openSettingsDialog({
      parent: document.body,
      host: 'desktop',
      settings: DEFAULT_APP_SETTINGS,
      languages: ['ja-JP'],
      onChange: (next) => changes.push(next),
    });
    const title = () => document.querySelector('.mm-settings-title')?.textContent;
    expect(title()).toBe('設定');
    const select = document.querySelector<HTMLSelectElement>('select[data-key="language"]')!;
    select.value = 'en';
    select.dispatchEvent(new Event('change'));
    expect(changes.at(-1)?.language).toBe('en');
    expect(title()).toBe('Settings');
    expect(document.querySelector('.mm-settings-heading')?.textContent).toBe('Appearance');
    expect(document.activeElement).toBe(document.querySelector('select[data-key="language"]'));
    expect(document.querySelector<HTMLSelectElement>('select[data-key="language"]')?.value).toBe(
      'en',
    );
  });
});
