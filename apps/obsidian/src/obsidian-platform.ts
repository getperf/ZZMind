import { normalizePath, type App, type TFile } from 'obsidian';
import {
  createBrowserPlatform,
  type EditorPlatform,
  FileChangedError,
  type FileLink,
  type OpenedDocument,
  type SaveRequest,
} from 'zzmind';
import { askInModal } from './confirm';

/** A vault file and its modified time when last read or written. */
export class VaultLink implements FileLink {
  constructor(
    readonly file: TFile,
    readonly mtime: number,
  ) {}
  get name() {
    return this.file.name;
  }
}

export function vaultDocument(file: TFile, text: string): OpenedDocument {
  return { name: file.name, text, link: new VaultLink(file, file.stat.mtime) };
}

/** `name` in `folder`, or `name 1`, `name 2`… when it is taken, as Obsidian names new notes. */
export function freeNotePath(app: App, folder: string, name: string): string {
  const base = name.replace(/\.md$/i, '');
  for (let n = 0; ; n++) {
    const path = normalizePath(`${folder}/${base}${n ? ` ${n}` : ''}.md`);
    if (!app.vault.getAbstractFileByPath(path)) return path;
  }
}

interface ObsidianHostOptions {
  app: App;
  owner: Document;
  /** The view's file, for placing a save-as next to it. */
  current: () => TFile | null;
  /** Opens another file in this view (the view remounts the editor). */
  openInView: (file: TFile) => void;
  /** Makes a new map note (the plugin's 新しいマインドマップ). */
  createMap: () => Promise<TFile | null>;
}

/**
 * The editor's platform inside Obsidian: files through the vault API, so Obsidian sees each write
 * as its own (index, sync, file explorer). Uploads and the clipboard stay the browser's.
 */
export function createObsidianPlatform(options: ObsidianHostOptions): EditorPlatform {
  const { app } = options;
  const browser = createBrowserPlatform(options.owner);
  let disposed = false;

  return {
    openTextDocument: () => browser.openTextDocument(),
    writeClipboard: (text) => browser.writeClipboard(text),
    // Opening is Obsidian's (file explorer, quick switcher): no openDocument. A new map is a
    // note made at once and shown in this view, which remounts the editor (so null here).
    boundToFile: true,
    // A save that failed before 新規 (the note changed outside): Obsidian's own question.
    confirm: (question) => askInModal(app, question),
    async createDocument() {
      if (disposed) throw new Error('the editor is disposed');
      // Null too when the user cancelled the name: the map stays as it is.
      const file = await options.createMap();
      if (file) options.openInView(file);
      return null;
    },
    async saveDocument({ text, link, suggestedName, overwrite }: SaveRequest) {
      if (disposed) throw new Error('the editor is disposed');
      if (link instanceof VaultLink) {
        if (!overwrite && link.file.stat.mtime !== link.mtime)
          throw new FileChangedError(link.name);
        await app.vault.modify(link.file, text);
        return new VaultLink(link.file, link.file.stat.mtime);
      }
      // Not in the menu (boundToFile); an import or a newer file still saves as a new note,
      // with a free name next to the current file.
      const file = await app.vault.create(
        freeNotePath(app, options.current()?.parent?.path ?? '', suggestedName),
        text,
      );
      return new VaultLink(file, file.stat.mtime);
    },
    dispose() {
      disposed = true;
      browser.dispose();
    },
  };
}
