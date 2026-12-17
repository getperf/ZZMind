export interface TextSource {
  name: string;
  text: string;
}

/** A file the host can write back to. Opaque to the editor: only the host reads its insides. */
export interface FileLink {
  readonly name: string;
}

/** An opened file; `link` is null when the host cannot write it back (a plain upload). */
export interface OpenedDocument extends TextSource {
  link: FileLink | null;
}

/**
 * The file changed outside the editor since it was opened or last saved. The editor words it
 * (src/i18n); the message is for developers.
 */
export class FileChangedError extends Error {
  constructor(readonly fileName: string) {
    super(`${fileName} changed outside`);
    this.name = 'FileChangedError';
  }
}

/** The user or the system did not let the host write the file (the browser's permission). */
export class WriteDeniedError extends Error {
  constructor() {
    super('writing the file was not allowed');
    this.name = 'WriteDeniedError';
  }
}

export interface SaveRequest {
  text: string;
  /** Where to write; null asks the user for a place (save as). */
  link: FileLink | null;
  /** Offered in the save dialog. */
  suggestedName: string;
  /** Write even if the file changed outside, after the user was told so. */
  overwrite?: boolean;
  /**
   * An autosave: never ask the user (no dialog, no permission prompt, no download). Resolves null
   * when the file cannot be written that way.
   */
  auto?: boolean;
}

/** A map kept until it has a file (new, imported, a sample), so a crash does not lose it. */
export interface DraftRecord {
  /** Letters, digits and `-` only: hosts use it as a file name. */
  id: string;
  /** The name offered when it is saved. */
  name: string;
  /** The map in the persistent format. */
  text: string;
  /** When it was last written or touched, in ms since the epoch. */
  updated: number;
}

/** Where a host keeps drafts: the app's data folder, or the browser's storage. */
export interface DraftStore {
  list: () => Promise<DraftRecord[]>;
  write: (draft: Omit<DraftRecord, 'updated'>) => Promise<void>;
  /** Marks a draft as still open, so another window does not offer it as left over. */
  touch: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

/** A map file used lately, as the start screen and ≡ list it. */
export interface RecentFile {
  /** Opaque to the editor: handed back to `RecentFiles.open`. */
  id: string;
  name: string;
  /** Where it is, shown under the name. */
  folder: string;
}

/** The files the host remembers across starts, newest first. */
export interface RecentFiles {
  list: () => Promise<RecentFile[]>;
  /** Reads the file; null when it is gone, and the host takes it off the list. */
  open: (id: string) => Promise<OpenedDocument | null>;
  /** The map is linked to this file (opened or saved): it moves to the top. Null when unchanged. */
  note: (link: FileLink) => Promise<RecentFile[] | null>;
}

/** Host capabilities only. No Electron, Obsidian or DOM types cross this boundary. */
export interface EditorPlatform {
  openTextDocument: () => Promise<TextSource | null>;
  writeClipboard: (text: string) => Promise<void>;
  /**
   * Map files. A host without `saveDocument` has no files and the editor
   * hides its file commands; one without `openDocument` opens files its own way (an Obsidian
   * view: the file explorer and the quick switcher). Both resolve null when the user cancels.
   */
  openDocument?: () => Promise<OpenedDocument | null>;
  /** Throws `FileChangedError` rather than write over a file changed outside. */
  saveDocument?: (request: SaveRequest) => Promise<FileLink | null>;
  /**
   * 新規 as a file the host makes at once (an Obsidian note), instead of an unsaved map. A host
   * that shows the new file in its own way resolves null, as for a cancelled dialog.
   */
  createDocument?: () => Promise<OpenedDocument | null>;
  /**
   * The host shows one file per view and copies files its own way (Obsidian's Duplicate): the
   * menu leaves out 名前を付けて保存. A map that cannot be written back still saves as a new file.
   */
  boundToFile?: boolean;
  /**
   * The host owns its files and gives their keys to the editor: Ctrl+N, Ctrl+O, Ctrl+S and
   * Ctrl+Shift+S. Left out where the host keeps those keys (Obsidian) or
   * cannot take them from the browser (the web version).
   */
  fileKeys?: boolean;
  /** Keeps a map without a file as a draft while it is unsaved. Without it, nothing is kept. */
  drafts?: DraftStore;
  /** Files used lately, offered at start and in ≡. Without it neither is shown. */
  recent?: RecentFiles;
  /** The app's settings screen, opened from ≡ 設定…. Without it, no item. */
  settings?: HostSettings;
  /**
   * The app's other windows (Tauri): 新規 and 開く go to a new window
   * unless this one holds a blank map. Without it they replace the map here, asking first.
   */
  windows?: HostWindows;
  /** Files dropped on the window from outside (Tauri: from Explorer). Without it, none. */
  drops?: FileDrops;
  /**
   * Asks the user before the map here is replaced although its changes could not be saved, as
   * the host asks its own questions (Obsidian: a modal). True goes on. Without it the editor
   * does not ask: it keeps the map and says so.
   */
  confirm?: (question: Question) => Promise<boolean>;
  dispose: () => void;
}

/** A yes-or-no question for `EditorPlatform.confirm`, in the user's words. */
export interface Question {
  message: string;
  /** The button that goes on; the host adds its own to cancel. */
  accept: string;
}

/** Files dropped on the window, opened as 開く opens a picked file. */
export interface FileDrops {
  /** Calls `handler` for each drop; returns what stops it. */
  listen: (handler: (drop: FileDrop) => void) => () => void;
}

/** One drop: the names of all its files, and a way to read one of them. */
export interface FileDrop {
  names: string[];
  /** Reads the file at `index`; null when it is not a file (gone, a folder). */
  open: (index: number) => Promise<OpenedDocument | null>;
}

/** Where 新規 and 開く go in a host with several windows, one map in each. */
export interface HostWindows {
  /** Opens a new window with the map at `link`, or with a new map. */
  open: (link: FileLink | null) => Promise<void>;
  /**
   * Brings forward the window that has `link`: 'here' when it is this one, 'elsewhere' when
   * another, null when none has it.
   */
  focus: (link: FileLink) => Promise<'here' | 'elsewhere' | null>;
  /** This window now holds `link` (null: a map without a file), for `focus` to find. */
  shows: (link: FileLink | null) => Promise<void>;
}

/** How the host shows its settings. */
export interface HostSettings {
  /** Tauri: its own settings screen. Obsidian: Obsidian's settings, at the plugin's page. */
  open: () => void;
  /** Ctrl+, opens it too. Left out in Obsidian, where Ctrl+, opens Obsidian's settings. */
  key?: boolean;
}
