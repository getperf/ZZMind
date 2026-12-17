/**
 * The editor's public entry: what hosts (Tauri, the Obsidian plugin) may use. Anything not
 * exported here is internal and may move without notice. Grouped by responsibility.
 */

// Editor: start a map in a container, and keep it saved.
export { startEditor, type StartOptions } from './editor/start';
export type { FileState, MindMapHandle } from './editor/mount';
export {
  keepSaved,
  discardMessage,
  leftoverToOpen,
  restoreMessage,
  saveBeforeClose,
  titleOf,
  type CloseChoice,
  type RestoreChoice,
} from './editor/autosave';

// Viewer: a view-only map, for maps pasted into notes.
export { mountMapViewer, type MapViewerHandle, type ViewerState } from './viewer/mount-viewer';

// File format.
export { BLOCK_LANGUAGE, serializePersistent } from './core/persistent-format';

// Platform: the contract between the editor and its host, and the hosts' building blocks.
export {
  FileChangedError,
  type DraftRecord,
  type DraftStore,
  type EditorPlatform,
  type FileLink,
  type OpenedDocument,
  type Question,
  type RecentFile,
  type SaveRequest,
} from './platform/contracts';
export { createBrowserPlatform, createBrowserTextMeasurer } from './platform/browser';
export {
  createPathPlatform,
  fileDocument,
  type PathBridge,
  type PathDrops,
  type PathFile,
} from './platform/path-bridge';
export type { MeasureText } from './layout/types';

// Settings: the user's app settings, the theme, and the desktop settings screen.
export {
  chooseSetting,
  messagesOf,
  parseAppSettings,
  settingItems,
  storeAppSettings,
  type AppSettings,
  type SettingItem,
} from './settings/app-settings';
export { markTheme, systemThemeSource, type ThemeSource } from './settings/theme';
export { openSettingsDialog, type SettingsDialog } from './settings/settings-dialog';

// Words: the dictionaries, the language to show, and errors in the user's words.
export {
  DEFAULT_MESSAGES,
  errorText,
  messagesFor,
  resolveLocale,
  type LanguageChoice,
  type Locale,
  type Messages,
} from './i18n';
