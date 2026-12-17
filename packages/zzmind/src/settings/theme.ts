import { resolveTheme, type ThemeChoice } from './app-settings';

/** Where 自動 looks: Windows in Tauri, Obsidian's own light or dark in Obsidian. */
export interface ThemeSource {
  dark: () => boolean;
  /**
   * The host has colour variables of its own for its light or dark (Obsidian), which the map
   * takes while its light or dark is the host's (theme.css, `data-theme-host`).
   */
  colors?: boolean;
  /** Calls `changed` when the host's light or dark changes; returns the unsubscribe. */
  watch: (changed: () => void) => () => void;
}

/** The system's light or dark, as the WebView reports it (`prefers-color-scheme`). */
export function systemThemeSource(view: Window): ThemeSource {
  const query = view.matchMedia?.('(prefers-color-scheme: dark)');
  return {
    dark: () => query?.matches ?? false,
    watch(changed) {
      if (!query) return () => {};
      query.addEventListener('change', changed);
      return () => query.removeEventListener('change', changed);
    },
  };
}

export interface ThemeMark {
  /** The user's choice changed. */
  set: (choice: ThemeChoice) => void;
  dispose: () => void;
}

/**
 * Keeps `data-theme="light|dark"` on the element that holds the map, following the host while
 * the choice is 自動; the colours are CSS alone (src/editor/theme.css).
 * With a host that has colours of its own, `data-theme-host="match"` says the map's light or
 * dark is the host's, so the map may take them.
 */
export function markTheme(
  element: HTMLElement,
  source: ThemeSource,
  initial: ThemeChoice,
): ThemeMark {
  let choice = initial;
  const apply = () => {
    const hostDark = source.dark();
    const theme = resolveTheme(choice, hostDark);
    element.dataset.theme = theme;
    if (source.colors && theme === (hostDark ? 'dark' : 'light'))
      element.dataset.themeHost = 'match';
    else delete element.dataset.themeHost;
  };
  const stop = source.watch(apply);
  apply();
  return {
    set(next) {
      choice = next;
      apply();
    },
    dispose() {
      stop();
      delete element.dataset.theme;
      delete element.dataset.themeHost;
    },
  };
}
