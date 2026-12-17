// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { helpGroups } from '../src/editor/model/hints';
import { en } from '../src/i18n/en';
import { ja } from '../src/i18n/ja';
import { resolveLocale } from '../src/i18n/locale';
import { mountMindMap, type MindMapHandle } from '../src/editor/mount';
import type { EditorPlatform } from '../src/platform/contracts';
import { XMIND8_PROFILE } from '../src/render/profile';
import { DEFAULT_SPACING } from '../src/layout/spacing';
import { resolveLayoutOptions } from '../src/render/resolve';
import {
  chooseSetting,
  DEFAULT_APP_SETTINGS,
  parseAppSettings,
  resolveTheme,
  messagesOf,
  settingItems,
  storeAppSettings,
  withAppSettings,
  type AppSettings,
} from '../src/settings/app-settings';
import { openSettingsDialog } from '../src/settings/settings-dialog';
import { markTheme, type ThemeSource } from '../src/settings/theme';

describe('app settings', () => {
  it('reads what a host kept, giving the default to anything missing or unknown', () => {
    expect(parseAppSettings(null)).toEqual({
      theme: 'auto',
      emphasisHue: 'green',
      language: 'auto',
      fontFamily: 'auto',
    });
    expect(
      parseAppSettings({ theme: 'dark', emphasisHue: 'blue', language: 'en', fontFamily: 'bizud' }),
    ).toEqual({ theme: 'dark', emphasisHue: 'blue', language: 'en', fontFamily: 'bizud' });
    expect(parseAppSettings({ language: 'fr' }).language).toBe('auto');
    expect(parseAppSettings({ fontFamily: 'Comic Sans' }).fontFamily).toBe('auto');
    expect(parseAppSettings({ theme: 'sepia', emphasisHue: 'pink' })).toEqual(DEFAULT_APP_SETTINGS);
    expect(parseAppSettings(['dark'])).toEqual(DEFAULT_APP_SETTINGS);
  });

  it('writes the version and keeps keys a newer version added', () => {
    const chosen = {
      theme: 'dark',
      emphasisHue: 'red',
      language: 'ja',
      fontFamily: 'meiryo',
    } as const;
    const stored = storeAppSettings({ version: 2, theme: 'light', future: 'x' }, chosen);
    expect(stored).toEqual({ version: 1, ...chosen, future: 'x' });
    expect(parseAppSettings(stored)).toEqual(chosen);
  });

  it('puts the hue over the profile and leaves the rest of emphasis alone', () => {
    expect(withAppSettings(XMIND8_PROFILE, DEFAULT_APP_SETTINGS, ['ja'])).toBe(XMIND8_PROFILE);
    const blue = withAppSettings(XMIND8_PROFILE, { ...DEFAULT_APP_SETTINGS, emphasisHue: 'blue' }, [
      'ja',
    ]);
    expect(blue.emphasis).toEqual({ ...XMIND8_PROFILE.emphasis, hue: 'blue' });
    expect(blue.typography).toBe(XMIND8_PROFILE.typography);
  });

  it('picks the font: 自動 by the screen language, each with a Japanese font behind it', () => {
    const font = (settings: Partial<AppSettings>, languages: string[]) =>
      withAppSettings(XMIND8_PROFILE, { ...DEFAULT_APP_SETTINGS, ...settings }, languages)
        .typography.fontFamily;
    expect(font({}, ['ja-JP'])).toBe(XMIND8_PROFILE.typography.fontFamily);
    expect(font({}, ['ja-JP'])).toMatch(/^"Meiryo"/);
    expect(font({}, ['en-US'])).toMatch(/^"Segoe UI", "Meiryo"/);
    // The screen's language decides 自動, not the host's when the user chose one.
    expect(font({ language: 'en' }, ['ja-JP'])).toMatch(/^"Segoe UI"/);
    expect(font({ fontFamily: 'meiryo' }, ['en-US'])).toMatch(/^"Meiryo"/);
    for (const choice of ['segoe', 'yugothic', 'bizud'] as const) {
      expect(font({ fontFamily: choice }, ['en-US'])).toContain('"Meiryo"');
    }
    expect(font({ fontFamily: 'bizud' }, ['ja'])).toMatch(/^"BIZ UDPGothic"/);
    const en = withAppSettings(XMIND8_PROFILE, DEFAULT_APP_SETTINGS, ['en']);
    expect(en.emphasis).toBe(XMIND8_PROFILE.emphasis);
    expect(resolveLayoutOptions(en, DEFAULT_SPACING).fontFamily).toBe(en.typography.fontFamily);
  });

  it('resolves 自動 from the host and keeps an explicit choice', () => {
    expect(resolveTheme('auto', true)).toBe('dark');
    expect(resolveTheme('auto', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
  });

  it('resolves the language: 自動 is Japanese only where the host is', () => {
    expect(resolveLocale('auto', ['ja-JP', 'en'])).toBe('ja');
    expect(resolveLocale('auto', ['ja'])).toBe('ja');
    expect(resolveLocale('auto', ['en-US', 'ja'])).toBe('en');
    expect(resolveLocale('auto', ['fr-FR'])).toBe('en');
    expect(resolveLocale('auto', [])).toBe('en');
    expect(resolveLocale('ja', ['en-US'])).toBe('ja');
    expect(messagesOf({ ...DEFAULT_APP_SETTINGS, language: 'en' }, ['ja'])).toBe(en);
    expect(messagesOf(DEFAULT_APP_SETTINGS, ['en-GB'])).toBe(en);
  });

  it('lists the rows each host draws: the language only on the desktop', () => {
    const keys = (host: 'desktop' | 'obsidian') => settingItems(ja, host).map((item) => item.key);
    expect(keys('desktop')).toEqual(['theme', 'emphasisHue', 'fontFamily', 'language']);
    expect(keys('obsidian')).toEqual(['theme', 'emphasisHue', 'fontFamily']);
    // The same five fonts in either language; only their names are translated.
    const fonts = (m: typeof ja) =>
      settingItems(m, 'desktop').find((item) => item.key === 'fontFamily')!.choices;
    expect(fonts(ja).map((choice) => choice.value)).toEqual(fonts(en).map((c) => c.value));
    expect(fonts(ja).map((choice) => choice.label)).toEqual([
      '自動',
      'Segoe UI',
      'メイリオ',
      '游ゴシック UI',
      'BIZ UDPゴシック',
    ]);
    expect(fonts(en).map((choice) => choice.label)).toEqual([
      'Auto',
      'Segoe UI',
      'Meiryo',
      'Yu Gothic UI',
      'BIZ UDPGothic',
    ]);
    expect(settingItems(ja, 'desktop')[0]!.description).toContain('Windows');
    expect(settingItems(ja, 'obsidian')[0]!.description).toContain('Obsidian');
    // Each language is named in its own words, whatever the screen's language.
    for (const m of [ja, en]) {
      const language = settingItems(m, 'desktop').find((item) => item.key === 'language')!;
      expect(language.choices.slice(1).map((choice) => choice.label)).toEqual([
        '日本語',
        'English',
      ]);
    }
    expect(chooseSetting(DEFAULT_APP_SETTINGS, 'language', 'fr')).toBe(DEFAULT_APP_SETTINGS);
    expect(chooseSetting(DEFAULT_APP_SETTINGS, 'language', 'en').language).toBe('en');
    expect(chooseSetting(DEFAULT_APP_SETTINGS, 'emphasisHue', 'pink')).toBe(DEFAULT_APP_SETTINGS);
    expect(chooseSetting(DEFAULT_APP_SETTINGS, 'theme', 'dark').theme).toBe('dark');
  });

  it('marks the theme on the map holder and follows the host while 自動', () => {
    let dark = false;
    let changed = () => {};
    const source: ThemeSource = {
      dark: () => dark,
      watch(listener) {
        changed = listener;
        return () => (changed = () => {});
      },
    };
    const holder = document.createElement('div');
    const mark = markTheme(holder, source, 'auto');
    expect(holder.dataset.theme).toBe('light');
    dark = true;
    changed();
    expect(holder.dataset.theme).toBe('dark');
    mark.set('light');
    expect(holder.dataset.theme).toBe('light');
    mark.dispose();
    expect(holder.dataset.theme).toBeUndefined();
  });

  it("marks when the map's light or dark is the host's, for a host with colours of its own", () => {
    let dark = true;
    let changed = () => {};
    const source: ThemeSource = {
      dark: () => dark,
      colors: true,
      watch(listener) {
        changed = listener;
        return () => (changed = () => {});
      },
    };
    const holder = document.createElement('div');
    const mark = markTheme(holder, source, 'auto');
    expect(holder.dataset.themeHost).toBe('match');
    mark.set('light');
    expect(holder.dataset.theme).toBe('light');
    expect(holder.dataset.themeHost).toBeUndefined();
    dark = false;
    changed();
    expect(holder.dataset.themeHost).toBe('match');
    mark.dispose();
    expect(holder.dataset.themeHost).toBeUndefined();
    // Without colours of its own (Tauri: Windows), the map keeps the app's colours.
    const plain = markTheme(holder, { dark: () => false, watch: () => () => {} }, 'auto');
    expect(holder.dataset.themeHost).toBeUndefined();
    plain.dispose();
  });

  it('lists Ctrl+, in the key list only where the host gives it to the editor', () => {
    const keys = (settings: boolean) =>
      helpGroups(ja, { settings })
        .flatMap((group) => group.hints)
        .map((hint) => hint.keys);
    expect(keys(false)).not.toContain('Ctrl+,');
    expect(keys(true)).toContain('Ctrl+,');
  });
});

describe('the settings screen (Tauri)', () => {
  afterEach(() => document.body.replaceChildren());

  it('draws the shown rows, applies a choice at once, and closes with Esc back to the map', () => {
    const map = document.createElement('button');
    document.body.append(map);
    map.focus();
    const changes: unknown[] = [];
    let closed = 0;
    openSettingsDialog({
      parent: document.body,
      host: 'desktop',
      settings: DEFAULT_APP_SETTINGS,
      onChange: (next) => changes.push(next),
      onClose: () => (closed += 1),
    });
    const dialog = document.querySelector<HTMLElement>('.mm-settings')!;
    expect(dialog.querySelector('.mm-settings-heading')?.textContent).toBe('表示');
    expect([...dialog.querySelectorAll('.mm-setting-name')].map((n) => n.textContent)).toEqual([
      'テーマ',
      '強調の色',
      'フォント',
      '言語',
    ]);
    const [themeSelect, select] = [...dialog.querySelectorAll<HTMLSelectElement>('select')];
    expect(document.activeElement).toBe(themeSelect);
    expect(themeSelect!.value).toBe('auto');
    expect(select!.value).toBe('green');
    select!.value = 'orange';
    select!.dispatchEvent(new Event('change'));
    expect(changes).toEqual([{ ...DEFAULT_APP_SETTINGS, emphasisHue: 'orange' }]);
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.mm-settings')).toBeNull();
    expect(closed).toBe(1);
    expect(document.activeElement).toBe(map);
  });

  it('gives focus to the map when what had it went away (the ≡ item)', () => {
    const item = document.createElement('button');
    const map = document.createElement('div');
    map.tabIndex = 0;
    document.body.append(item, map);
    item.focus();
    const dialog = openSettingsDialog({
      parent: document.body,
      host: 'desktop',
      settings: DEFAULT_APP_SETTINGS,
      onChange: () => {},
      fallbackFocus: () => map,
    });
    item.remove();
    dialog.close();
    expect(document.activeElement).toBe(map);
  });
});

describe('the settings in the editor', () => {
  let container: HTMLElement;
  let handle: MindMapHandle;
  let opened: number;

  async function mount(settings: EditorPlatform['settings']) {
    container = document.createElement('div');
    document.body.append(container);
    const platform: EditorPlatform = {
      openTextDocument: async () => null,
      writeClipboard: async () => {},
      ...(settings ? { settings } : {}),
      dispose() {},
    };
    await act(async () => {
      handle = mountMindMap(container, {
        document: {
          root: { id: 'r', text: 'root', children: [], highlight: true },
          sourceName: 'm.txt',
        },
        platform,
        measureText: (text, fontSize) => text.length * fontSize * 0.6,
        languages: ['ja'],
        appSettings: { ...DEFAULT_APP_SETTINGS, emphasisHue: 'red' },
      });
    });
  }

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    opened = 0;
  });

  afterEach(async () => {
    await act(async () => handle.dispose());
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  const labels = () =>
    [...container.querySelectorAll('.main-menu-list button')].map((b) => b.textContent);
  const openMenu = () =>
    act(async () => container.querySelector<HTMLButtonElement>('.main-menu-button')!.click());
  const ctrlComma = () =>
    act(async () => {
      const event = new KeyboardEvent('keydown', {
        key: ',',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      container.querySelector('.map-viewport')!.dispatchEvent(event);
      return event;
    });

  it('draws emphasis in the user hue and changes it without a remount', async () => {
    await mount(undefined);
    const node = () => container.querySelector('.node.highlight')!;
    expect(node().classList.contains('hue-red')).toBe(true);
    await act(async () => handle.setAppSettings({ ...DEFAULT_APP_SETTINGS, emphasisHue: 'blue' }));
    expect(node().classList.contains('hue-blue')).toBe(true);
  });

  it('measures and draws in the user font, and changes it without a remount', async () => {
    await mount(undefined);
    const root = () => container.querySelector<HTMLElement>('.mindmap-editor')!;
    expect(root().style.getPropertyValue('--mm-map-font')).toMatch(/^"Meiryo"/);
    await act(async () =>
      handle.setAppSettings({ ...DEFAULT_APP_SETTINGS, emphasisHue: 'red', fontFamily: 'bizud' }),
    );
    expect(root().style.getPropertyValue('--mm-map-font')).toMatch(/^"BIZ UDPGothic"/);
  });

  it('offers 設定… with Ctrl+, where the host gives the key (Tauri)', async () => {
    await mount({ open: () => (opened += 1), key: true });
    await openMenu();
    expect(labels()).toContain('設定…Ctrl+,');
    const event = await ctrlComma();
    expect(event.defaultPrevented).toBe(true);
    expect(opened).toBe(1);
  });

  it('offers 設定… without the key in Obsidian, and leaves Ctrl+, alone', async () => {
    await mount({ open: () => (opened += 1) });
    await openMenu();
    expect(labels()).toContain('設定…');
    const event = await ctrlComma();
    expect(event.defaultPrevented).toBe(false);
    expect(opened).toBe(0);
  });

  it('has no 設定… where the host has no settings (the web version)', async () => {
    await mount(undefined);
    await openMenu();
    expect(labels().some((label) => label?.startsWith('設定'))).toBe(false);
  });
});
