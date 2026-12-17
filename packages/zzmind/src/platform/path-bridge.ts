import {
  FileChangedError,
  type DraftStore,
  type EditorPlatform,
  type FileDrops,
  type FileLink,
  type HostWindows,
  type OpenedDocument,
  type RecentFile,
  type RecentFiles,
  type SaveRequest,
  type TextSource,
} from './contracts';

/**
 * What a desktop host (Tauri's Rust side) does with real paths. Kept
 * to plain data so it crosses IPC as is; the host owns the dialogs and the file system.
 */
export interface PathBridge {
  /** Shows the open dialog; null when cancelled. */
  pickOpen: (kind: 'map' | 'text') => Promise<PathFile | null>;
  /**
   * Writes `text`. With `path` null the host asks where (save as) and resolves null on cancel.
   * With `expectedMtime` set, the host writes only if the file still has that modified time.
   */
  write: (request: PathWrite) => Promise<PathWritten | null>;
  /** The app's draft folder, for maps without a file. */
  drafts?: DraftStore;
  /** The files used lately, kept by the host across starts. */
  recent?: PathRecent;
  /** The app's other windows, by the path each holds. */
  windows?: PathWindows;
  /** Files dropped on this window, by path. */
  drops?: PathDrops;
}

/** `FileDrops` in paths. */
export interface PathDrops {
  /** Calls `handler` with the paths of each drop; returns what stops it. */
  listen: (handler: (paths: string[]) => void) => () => void;
  /** Reads a dropped file; null when it is not a file (gone, a folder). */
  open: (path: string) => Promise<PathFile | null>;
}

/** `HostWindows` in paths. */
export interface PathWindows {
  /** A new window with the map at `path`, or with a new map. */
  open: (path: string | null) => Promise<void>;
  /** Brings forward the window holding `path`: 'here', 'elsewhere', or null when none has it. */
  focus: (path: string) => Promise<'here' | 'elsewhere' | null>;
  shows: (path: string | null) => Promise<void>;
}

/** The host's list of map files used lately, newest first. The id is the path. */
export interface PathRecent {
  list: () => Promise<RecentFile[]>;
  /** Moves `path` to the top and returns the list. */
  add: (path: string) => Promise<RecentFile[]>;
  /** Reads it; null when it is gone, and the host takes it off the list. */
  open: (path: string) => Promise<PathFile | null>;
}

export interface PathFile {
  path: string;
  name: string;
  text: string;
  mtime: number;
}

export interface PathWrite {
  path: string | null;
  suggestedName: string;
  text: string;
  expectedMtime: number | null;
}

export type PathWritten =
  { path: string; name: string; mtime: number; changed?: false } | { changed: true };

class PathLink implements FileLink {
  constructor(
    readonly name: string,
    readonly path: string,
    readonly mtime: number,
  ) {}
}

/** Turns a desktop host's path bridge into the editor's platform. */
export function createPathPlatform(owner: Document, bridge: PathBridge): EditorPlatform {
  let disposed = false;
  const alive = () => {
    if (disposed) throw new Error('the editor is disposed');
  };
  return {
    async openTextDocument(): Promise<TextSource | null> {
      const file = await bridge.pickOpen('text');
      return file && !disposed ? { name: file.name, text: file.text } : null;
    },
    async openDocument(): Promise<OpenedDocument | null> {
      const file = await bridge.pickOpen('map');
      if (!file || disposed) return null;
      return fileDocument(file);
    },
    async saveDocument({ text, link, suggestedName, overwrite, auto }: SaveRequest) {
      alive();
      const linked = link instanceof PathLink ? link : null;
      // Without a path the host would show the save dialog.
      if (auto && !linked) return null;
      const written = await bridge.write({
        path: linked?.path ?? null,
        suggestedName,
        text,
        expectedMtime: linked && !overwrite ? linked.mtime : null,
      });
      if (!written) return null;
      if (written.changed) throw new FileChangedError(linked?.name ?? suggestedName);
      return new PathLink(written.name, written.path, written.mtime);
    },
    async writeClipboard(text) {
      alive();
      const clipboard = owner.defaultView?.navigator.clipboard;
      if (!clipboard) throw new Error('no clipboard');
      await clipboard.writeText(text);
    },
    // A desktop window: no browser keeps Ctrl+N or Ctrl+O, and the app owns its files.
    fileKeys: true,
    ...(bridge.drafts ? { drafts: bridge.drafts } : {}),
    ...(bridge.recent ? { recent: recentFiles(bridge.recent, () => disposed) } : {}),
    ...(bridge.windows ? { windows: hostWindows(bridge.windows) } : {}),
    ...(bridge.drops ? { drops: fileDrops(bridge.drops, () => disposed) } : {}),
    dispose() {
      disposed = true;
    },
  };
}

/** A file the host read at start (a path on the command line), linked for Ctrl+S. */
export function fileDocument(file: PathFile): OpenedDocument {
  return {
    name: file.name,
    text: file.text,
    link: new PathLink(file.name, file.path, file.mtime),
  };
}

/** The bridge's windows as the editor's: a link the bridge did not make has no path to find. */
function hostWindows(windows: PathWindows): HostWindows {
  const pathOf = (link: FileLink | null) => (link instanceof PathLink ? link.path : null);
  return {
    open: (link) => windows.open(pathOf(link)),
    async focus(link) {
      const path = pathOf(link);
      return path === null ? null : windows.focus(path);
    },
    shows: (link) => windows.shows(pathOf(link)),
  };
}

/**
 * The bridge's list as the editor's. Each autosave links the map anew, so a path already on top
 * is not written again.
 */
function recentFiles(recent: PathRecent, disposed: () => boolean): RecentFiles {
  let top: string | null = null;
  return {
    list: () => recent.list(),
    async open(id) {
      const file = await recent.open(id);
      return file && !disposed() ? fileDocument(file) : null;
    },
    async note(link) {
      if (!(link instanceof PathLink) || link.path === top) return null;
      top = link.path;
      return recent.add(link.path);
    },
  };
}

/** The bridge's drops as the editor's: the names are the paths' last parts. */
function fileDrops(drops: PathDrops, disposed: () => boolean): FileDrops {
  return {
    listen: (handler) =>
      drops.listen((paths) => {
        if (disposed() || paths.length === 0) return;
        handler({
          names: paths.map((path) => path.split(/[\\/]/).pop() ?? path),
          async open(index) {
            const path = paths[index];
            if (path === undefined) return null;
            const file = await drops.open(path);
            return file && !disposed() ? fileDocument(file) : null;
          },
        });
      }),
  };
}
