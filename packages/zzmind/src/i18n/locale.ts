import { en } from './en';
import { ja } from './ja';
import type { Messages } from './messages';

/** The languages the screen comes in. */
export type Locale = 'ja' | 'en';
/** What the user picks: `auto` follows the host (Windows, the browser, Obsidian). */
export type LanguageChoice = 'auto' | Locale;
export const LANGUAGE_CHOICES: readonly LanguageChoice[] = ['auto', 'ja', 'en'];

const MESSAGES: { [L in Locale]: Messages } = { ja, en };

/** The host's languages, most preferred first: the browser's, or none outside one. */
export function hostLanguages(): readonly string[] {
  return typeof navigator === 'undefined' ? [] : navigator.languages;
}

/**
 * The language to show. `auto`: Japanese when the host's first language is Japanese, else
 * English, which is also the language for any other host language.
 */
export function resolveLocale(
  choice: LanguageChoice,
  languages: readonly string[] = hostLanguages(),
): Locale {
  if (choice !== 'auto') return choice;
  return languages[0]?.toLowerCase().startsWith('ja') ? 'ja' : 'en';
}

export const messagesFor = (locale: Locale): Messages => MESSAGES[locale];
