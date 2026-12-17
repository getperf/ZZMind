import { createRoot } from 'react-dom/client';
import type { MindMapDocument } from '../core/document';
import type { LayoutOptions, MeasureText } from '../layout/types';
import type { LayoutMetrics } from '../render/metrics';
import type { DraftRecord, EditorPlatform, OpenedDocument } from '../platform/contracts';
import { DEFAULT_PROFILE, type RenderProfile } from '../render/profile';
import { MessagesContext } from '../i18n/react';
import {
  DEFAULT_APP_SETTINGS,
  messagesOf,
  sameLook,
  withAppSettings,
  type AppSettings,
} from '../settings/app-settings';
import { MindMapEditor } from './components/MindMapEditor';
import { loadDraft } from './drafts';
import { loadMapFile, noteText, type LoadNote } from './file-session';
import { EditorStore } from './state';
import './theme.css';
import './editor.css';

export interface MountOptions {
  document: MindMapDocument;
  platform: EditorPlatform;
  measureText: MeasureText;
  /** The user's app settings; the defaults when omitted. */
  appSettings?: AppSettings;
  /**
   * The host's languages, most preferred first, for the language 自動: Obsidian's. The
   * browser's (`navigator.languages`) when omitted.
   */
  languages?: readonly string[];
  /** Called after each layout with the look and its measurements (the tests read them). */
  onLayout?: (report: LayoutReport) => void;
  /** Called when the camera zoom changes, for hosts that show on-screen text size. */
  onScale?: (scale: number) => void;
  /**
   * A map file to start with, read as if opened from the header (a host that is bound to one
   * file, such as an Obsidian view or a desktop app given a path). `document` is replaced.
   */
  file?: OpenedDocument;
  /** A draft left over from a window that closed without saving it, opened instead of `file`. */
  draft?: DraftRecord;
  /**
   * Gives the map focus at start, so its keys work before the first click. For a window that
   * holds only the map (Tauri); an Obsidian view gets focus from Obsidian.
   */
  autoFocus?: boolean;
}

export interface LayoutReport {
  profile: RenderProfile;
  options: LayoutOptions;
  metrics: LayoutMetrics;
}

/**
 * What a host's save comes to. 'clean': nothing to save. 'nolink': the map has no file to write
 * to (new, imported, or read only), so only a save as can keep it. 'changed': the file changed
 * outside, and a save that writes over it is left to the user. 'cancelled': the save-as dialog
 * was closed.
 */
export type SaveOutcome = 'saved' | 'clean' | 'cancelled' | 'changed' | 'nolink' | 'failed';

export interface HostSaveOptions {
  /** Ask where to save, as Ctrl+Shift+S does. Without it the map is saved only to its file. */
  saveAs?: boolean;
  /** Keep the text being typed into a node (on close). Otherwise the draft stays a draft. */
  commitDraft?: boolean;
}

/** The editor's side of a host's save: filled in by the editor while it is mounted. */
export interface EditorSession {
  isDirty: () => boolean;
  save: (options: HostSaveOptions) => Promise<SaveOutcome>;
  /** Throws the map's draft away (closing without saving). */
  discard: () => Promise<void>;
}

/** What a host shows of the map, such as in its window title. */
export interface FileState {
  name: string;
  dirty: boolean;
  /** Whether the map has a file; without one it is kept only as a draft. */
  linked: boolean;
}

/** Passed to the editor so the host can follow unsaved changes and save them (autosave). */
export interface HostLink {
  session: EditorSession | null;
  /** Called after each change that leaves the map unsaved. */
  changed: () => void;
  /** Called when the name, the ● or the file changes. */
  described: (state: FileState) => void;
}

export interface MindMapHandle {
  /** The user changed the app settings: the map is drawn with them at once. */
  setAppSettings: (settings: AppSettings) => void;
  /** Whether the map or its gaps and wrap width differ from what was last saved or opened. */
  isDirty: () => boolean;
  /** Calls `listener` after each change that leaves the map unsaved; returns the unsubscribe. */
  onChange: (listener: () => void) => () => void;
  /**
   * Saves without asking, to the file the map came from, waiting for a save in progress. It does
   * not write over a file changed outside ('changed'); with `saveAs` it asks where to save.
   */
  save: (options?: HostSaveOptions) => Promise<SaveOutcome>;
  /** The open file was renamed by the host (its link still writes to it): shows the new name. */
  setFileName: (name: string) => void;
  /** Calls `listener` now and whenever the name, the ● or the file changes. */
  onFileState: (listener: (state: FileState) => void) => () => void;
  /** Throws away the map's draft, for a close the user chose not to save. */
  discard: () => Promise<void>;
  dispose: () => void;
}

/** Each mount owns its platform adapter and releases it on unmount. */
export function mountMindMap(container: HTMLElement, options: MountOptions): MindMapHandle {
  let appSettings = options.appSettings ?? DEFAULT_APP_SETTINGS;
  let messages = messagesOf(appSettings, options.languages);
  const store = new EditorStore(options.document, messages.document);
  let notice: LoadNote | null = null;
  if (options.draft) {
    const loaded = loadDraft(options.draft);
    store.load(loaded, { unsaved: true });
    notice = loaded.note;
  } else if (options.file) store.load(loadMapFile(options.file));
  const root = createRoot(container);
  const baseProfile = DEFAULT_PROFILE;
  let profile = withAppSettings(baseProfile, appSettings, options.languages);
  const listeners = new Set<() => void>();
  const fileListeners = new Set<(state: FileState) => void>();
  let fileState: FileState | null = null;
  const host: HostLink = {
    session: null,
    changed: () => listeners.forEach((listener) => listener()),
    described(state) {
      fileState = state;
      fileListeners.forEach((listener) => listener(state));
    },
  };
  // The notice at start is worded once: it stays as it was shown if the language changes.
  const startNotice = notice ? noteText(messages, notice) : '';
  const render = () =>
    root.render(
      <MessagesContext.Provider value={messages}>
        <MindMapEditor
          store={store}
          platform={options.platform}
          measureText={options.measureText}
          profile={profile}
          {...(options.onLayout ? { onLayout: options.onLayout } : {})}
          {...(options.onScale ? { onScale: options.onScale } : {})}
          autoFocus={options.autoFocus ?? false}
          host={host}
          notice={startNotice}
        />
      </MessagesContext.Provider>,
    );
  function setAppSettings(next: AppSettings) {
    if (disposed) return;
    appSettings = next;
    // The hue, the font and the language are drawn from them; the theme is the host's (data-theme).
    const nextMessages = messagesOf(appSettings, options.languages);
    const nextProfile = withAppSettings(baseProfile, appSettings, options.languages);
    if (sameLook(nextProfile, profile) && nextMessages === messages) return;
    profile = nextProfile;
    messages = nextMessages;
    store.setTexts(messages.document);
    render();
  }
  render();
  let disposed = false;
  return {
    setAppSettings,
    isDirty: () => host.session?.isDirty() ?? false,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setFileName(name) {
      if (!disposed) store.renameFile(name);
    },
    onFileState(listener) {
      fileListeners.add(listener);
      if (fileState) listener(fileState);
      return () => fileListeners.delete(listener);
    },
    async discard() {
      if (!disposed && host.session) await host.session.discard();
    },
    async save(saveOptions = {}) {
      if (disposed || !host.session) return 'failed';
      return host.session.save(saveOptions);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      listeners.clear();
      fileListeners.clear();
      try {
        root.unmount();
      } finally {
        options.platform.dispose();
      }
    },
  };
}
