import {
  hostLanguages,
  LANGUAGE_CHOICES,
  messagesFor,
  resolveLocale,
  type LanguageChoice,
  type Locale,
} from '../i18n/locale';
import type { Messages } from '../i18n/messages';
import {
  DEFAULT_PROFILE,
  EMPHASIS_HUES,
  type EmphasisHue,
  type RenderProfile,
} from '../render/profile';

/**
 * The user's settings for the whole app: the same
 * items in Tauri and Obsidian. The host keeps them (Tauri: settings.json, Obsidian: the plugin's
 * data) and hands them to the editor; nothing here is written into map files.
 */
export type ThemeChoice = 'auto' | 'light' | 'dark';
/** The map's font: fonts Windows ships, the same five in either language. */
export type FontChoice = 'auto' | 'segoe' | 'meiryo' | 'yugothic' | 'bizud';
export type Theme = 'light' | 'dark';

export interface AppSettings {
  /** `auto` follows Windows (Tauri) or Obsidian. */
  theme: ThemeChoice;
  /** The hue of emphasized branches (`hl`); the other parts of emphasis stay the profile's. */
  emphasisHue: EmphasisHue;
  /** The language of the screen; `auto` follows the host. Obsidian always has `auto`. */
  language: LanguageChoice;
  /** `auto` is Meiryo for a Japanese screen and Segoe UI for an English one. */
  fontFamily: FontChoice;
}

const APP_SETTINGS_VERSION = 1;
const THEME_CHOICES: readonly ThemeChoice[] = ['auto', 'light', 'dark'];
const FONT_CHOICES: readonly FontChoice[] = ['auto', 'segoe', 'meiryo', 'yugothic', 'bizud'];
/**
 * Each font with a Japanese one behind it, so kanji and kana keep their Japanese forms whatever
 * the screen's language. The layout measures with the same list the CSS draws with.
 */
const FONT_FAMILIES: { [F in Exclude<FontChoice, 'auto'>]: string } = {
  segoe: '"Segoe UI", "Meiryo", sans-serif',
  meiryo: DEFAULT_PROFILE.typography.fontFamily,
  yugothic: '"Yu Gothic UI", "Meiryo", sans-serif',
  bizud: '"BIZ UDPGothic", "Meiryo", sans-serif',
};
export const DEFAULT_APP_SETTINGS: AppSettings = {
  theme: 'auto',
  emphasisHue: DEFAULT_PROFILE.emphasis.hue,
  language: 'auto',
  fontFamily: 'auto',
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** What a host read back: an item that is missing or not one of its choices gets the default. */
export function parseAppSettings(value: unknown): AppSettings {
  const source = isRecord(value) ? value : {};
  const pick = <T extends string>(choices: readonly T[], input: unknown, fallback: T): T =>
    choices.find((choice) => choice === input) ?? fallback;
  return {
    theme: pick(THEME_CHOICES, source.theme, DEFAULT_APP_SETTINGS.theme),
    emphasisHue: pick(EMPHASIS_HUES, source.emphasisHue, DEFAULT_APP_SETTINGS.emphasisHue),
    language: pick(LANGUAGE_CHOICES, source.language, DEFAULT_APP_SETTINGS.language),
    fontFamily: pick(FONT_CHOICES, source.fontFamily, DEFAULT_APP_SETTINGS.fontFamily),
  };
}

/**
 * What a host writes: the settings over what it read, so keys a newer version added are kept.
 */
export function storeAppSettings(read: unknown, settings: AppSettings): Record<string, unknown> {
  return { ...(isRecord(read) ? read : {}), version: APP_SETTINGS_VERSION, ...settings };
}

/** The CSS font-family list of a font choice; 自動 by the screen's language. */
export function fontFamilyOf(choice: FontChoice, locale: Locale): string {
  return FONT_FAMILIES[choice === 'auto' ? (locale === 'ja' ? 'meiryo' : 'segoe') : choice];
}

/**
 * The profile the editor draws with: the user's emphasis hue and font over the profile's. The
 * same profile when neither differs, so a host can tell nothing needs drawing again.
 */
export function withAppSettings(
  profile: RenderProfile,
  settings: AppSettings,
  languages: readonly string[] = hostLanguages(),
): RenderProfile {
  const fontFamily = fontFamilyOf(settings.fontFamily, resolveLocale(settings.language, languages));
  const sameHue = profile.emphasis.hue === settings.emphasisHue;
  const sameFont = profile.typography.fontFamily === fontFamily;
  if (sameHue && sameFont) return profile;
  return {
    ...profile,
    emphasis: sameHue ? profile.emphasis : { ...profile.emphasis, hue: settings.emphasisHue },
    typography: sameFont ? profile.typography : { ...profile.typography, fontFamily },
  };
}

/** Whether two profiles from `withAppSettings` draw alike: the parts the settings change. */
export const sameLook = (a: RenderProfile, b: RenderProfile) =>
  a.emphasis.hue === b.emphasis.hue && a.typography.fontFamily === b.typography.fontFamily;

export function resolveTheme(choice: ThemeChoice, hostDark: boolean): Theme {
  return choice === 'auto' ? (hostDark ? 'dark' : 'light') : choice;
}

/** Which host shows the settings: it decides what 自動 follows. */
export type SettingsHost = 'desktop' | 'obsidian';

export interface SettingChoice {
  value: string;
  label: string;
}

/** One row of the settings screen, in the user's words, drawn the same way by Tauri and Obsidian. */
export interface SettingItem {
  key: keyof AppSettings;
  name: string;
  description: string;
  choices: readonly SettingChoice[];
}

interface SettingRow {
  key: keyof AppSettings;
  values: readonly string[];
  /** The hosts that show it: Obsidian has no language row, since the map follows Obsidian's. */
  hosts: readonly SettingsHost[];
}

const BOTH: readonly SettingsHost[] = ['desktop', 'obsidian'];

/** The settings screen's rows, in order. A new item is one more entry here and its words. */
const SETTING_ROWS: readonly SettingRow[] = [
  { key: 'theme', values: THEME_CHOICES, hosts: BOTH },
  { key: 'emphasisHue', values: EMPHASIS_HUES, hosts: BOTH },
  { key: 'fontFamily', values: FONT_CHOICES, hosts: BOTH },
  { key: 'language', values: LANGUAGE_CHOICES, hosts: ['desktop'] },
];

/** The rows `host` shows, in the words of `m`. */
export function settingItems(m: Messages, host: SettingsHost): SettingItem[] {
  const follows = host === 'obsidian' ? 'Obsidian' : 'Windows';
  return SETTING_ROWS.filter((row) => row.hosts.includes(host)).map(({ key, values }) => {
    const text = m.settings[key];
    const labels: Record<string, string> = text.choices;
    return {
      key,
      name: text.name,
      description: text.description(follows),
      choices: values.map((value) => ({ value, label: labels[value] ?? value })),
    };
  });
}

/** The settings with one row's choice; a value that is not one of its choices changes nothing. */
export function chooseSetting(
  settings: AppSettings,
  key: keyof AppSettings,
  value: string,
): AppSettings {
  const row = SETTING_ROWS.find((entry) => entry.key === key);
  if (!row?.values.includes(value)) return settings;
  return parseAppSettings({ ...settings, [key]: value });
}

/** The words the settings ask for: the chosen language, or the host's for 自動. */
export const messagesOf = (
  settings: AppSettings,
  languages: readonly string[] = hostLanguages(),
): Messages => messagesFor(resolveLocale(settings.language, languages));
