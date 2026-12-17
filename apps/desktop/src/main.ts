import { invoke } from '@tauri-apps/api/core';
import { emit, listen } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  type AppSettings,
  type CloseChoice,
  createPathPlatform,
  type DraftRecord,
  type DraftStore,
  fileDocument,
  type FileState,
  keepSaved,
  leftoverToOpen,
  markTheme,
  messagesOf,
  type Messages,
  type MindMapHandle,
  openSettingsDialog,
  parseAppSettings,
  type PathBridge,
  type PathFile,
  type RecentFile,
  type RestoreChoice,
  restoreMessage,
  saveBeforeClose,
  type SettingsDialog,
  startEditor,
  storeAppSettings,
  systemThemeSource,
  titleOf,
} from 'zzmind';
import './host.css';

/** The words of the window and its dialogs: the settings' language, else Windows'. */
let m: Messages;
// The Rust side (src-tauri/src/main.rs) owns the dialogs, the files and the draft folder.
const drafts: DraftStore = {
  list: () => invoke<DraftRecord[]>('draft_list'),
  write: (draft) => invoke('draft_write', { draft }),
  touch: (id) => invoke('draft_touch', { id }),
  remove: (id) => invoke('draft_remove', { id }),
};
const bridge: PathBridge = {
  // Rust keeps no words: the dialogs get theirs from here.
  pickOpen: (kind) =>
    invoke<PathFile | null>('pick_open', {
      kind,
      filter: kind === 'text' ? m.host.filters.tabText : m.host.filters.maps,
    }),
  write: (request) => invoke('write_map', { request, filter: m.host.filters.markdown }),
  drafts,
  recent: {
    list: () => invoke<RecentFile[]>('recent_list'),
    add: (path) => invoke<RecentFile[]>('recent_add', { path }),
    open: (path) => invoke<PathFile | null>('recent_open', { path }),
  },
  // One map in each window; Rust knows which file each holds.
  windows: {
    open: (path) => invoke('window_open', { path }),
    focus: (path) => invoke<'here' | 'elsewhere' | null>('window_focus', { path }),
    shows: (path) => invoke('window_shows', { path }),
  },
  // Files dropped from Explorer: Tauri hands over their paths, Rust reads the one opened.
  drops: {
    listen(handler) {
      let stopped = false;
      const unlisten = getCurrentWebview().onDragDropEvent(({ payload }) => {
        if (!stopped && payload.type === 'drop') handler(payload.paths);
      });
      return () => {
        stopped = true;
        void unlisten.then((stop) => stop());
      };
    },
    open: (path) => invoke<PathFile | null>('path_open', { path }),
  },
};
/** This window's label: `main` for the one a start opens, `map-N` for 新規 and 開く. */
const label = getCurrentWindow().label;
/** The event that hands a settings change to the other windows. */
const SETTINGS_EVENT = 'settings-changed';
const container = window.document.querySelector<HTMLElement>('#app');
if (!container) throw new Error('no #app to start in');

// Read before the map is drawn, so its colours do not switch once it shows.
let settingsRead = await invoke<unknown>('settings_read').catch(() => null);
let appSettings = parseAppSettings(settingsRead);
m = messagesOf(appSettings);
// On <html>, so the settings screen (on <body>) takes the same light or dark as the map.
const theme = markTheme(
  window.document.documentElement,
  systemThemeSource(window),
  appSettings.theme,
);
followWindowTheme(appSettings);
let settingsDialog: SettingsDialog | null = null;
let editor: MindMapHandle | null = null;
/** Writes the window title again, in a language just chosen. */
let retitle = () => {};

/** ≡ 設定… and Ctrl+,: the app's own settings screen, kept in settings.json. */
function openSettings() {
  if (settingsDialog) return;
  settingsDialog = openSettingsDialog({
    parent: window.document.body,
    host: 'desktop',
    settings: appSettings,
    onChange(next: AppSettings) {
      applySettings(next);
      settingsRead = storeAppSettings(settingsRead, next);
      invoke('settings_write', { value: settingsRead }).catch((error) =>
        console.error('could not save the settings', error),
      );
      void emit(SETTINGS_EVENT, { from: label, value: settingsRead }).catch(() => {});
    },
    onClose: () => (settingsDialog = null),
    fallbackFocus: () => window.document.querySelector<HTMLElement>('#app .map-viewport'),
  });
}

/** Shows `next` in this window: its words, its look, its title bar. */
function applySettings(next: AppSettings) {
  appSettings = next;
  m = messagesOf(next);
  editor?.setAppSettings(next);
  retitle();
  theme.set(next.theme);
  followWindowTheme(next);
}

// A change made in another window shows here too; that window has written settings.json already.
await listen<{ from: string; value: unknown }>(SETTINGS_EVENT, ({ payload }) => {
  if (payload.from === label) return;
  settingsRead = payload.value;
  applySettings(parseAppSettings(payload.value));
});

/**
 * The title bar: Windows' own for 自動, else the chosen one. Asked
 * before the map is drawn, so a chosen dark does not start under a light title bar for long.
 */
function followWindowTheme(settings: AppSettings) {
  const chosen = settings.theme === 'auto' ? null : settings.theme;
  void getCurrentWindow()
    .setTheme(chosen)
    .catch((error) => console.error('could not set the title bar theme', error));
}

// A file gone between 開く and its window opening leaves a new map, as a cancelled 開く would.
const initial = await invoke<PathFile | null>('initial_file').catch((error) => {
  console.error('could not read the file to start with', error);
  return null;
});
// A file named at start is what the user asked for; a left-over draft waits for a plain start.
// Only the window of a start asks: one of 新規 or 開く opens what it was asked to.
const draft =
  initial || label !== 'main'
    ? undefined
    : await leftoverToOpen(drafts, (found, more) =>
        invoke<RestoreChoice>('ask_restore', {
          message: restoreMessage(m, found, more),
          buttons: m.host.restoreButtons,
        }),
      );
editor = await startEditor(container, {
  platform: {
    ...createPathPlatform(window.document, bridge),
    settings: { open: openSettings, key: true },
  },
  appSettings,
  ...(initial ? { file: fileDocument(initial) } : {}),
  ...(draft ? { draft } : {}),
  autoFocus: true,
});
if (editor) await keepWindow(editor);

/**
 * Autosave, the title, and the save on close. WebView2 ignores `beforeunload`, so the close is
 * held here; only a map that could not be kept in a file (a draft, changed outside, failed) asks.
 */
async function keepWindow(editor: MindMapHandle) {
  let autosave = keepSaved(editor);
  const window = getCurrentWindow();
  let shown: FileState | null = null;
  const showTitle = () => {
    if (shown) void window.setTitle(titleOf(m, shown)).catch(() => {});
  };
  editor.onFileState((state) => {
    shown = state;
    showTitle();
  });
  retitle = showTitle;
  // Tauri closes the window once this resolves, unless it was prevented.
  await window.onCloseRequested(async (event) => {
    autosave.cancel();
    const close = await saveBeforeClose(editor, (reason) =>
      invoke<CloseChoice>('ask_unsaved', {
        message: m.host.unsaved(reason),
        buttons: m.host.unsavedButtons,
      }),
    );
    if (close) return;
    event.preventDefault();
    autosave = keepSaved(editor);
  });
}
