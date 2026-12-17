import { Modal, normalizePath, TFolder, type App, type TFile } from 'obsidian';
import { words } from './words';

/**
 * Where a new map goes: next to the file it is made from (the default), where
 * Obsidian puts new notes, or a folder the user names. Obsidian's own default for new notes is
 * the vault's root, which is why maps ended up there.
 */
export type NewMapLocation = 'current' | 'obsidian' | 'folder';
export const NEW_MAP_LOCATIONS: readonly NewMapLocation[] = ['current', 'obsidian', 'folder'];

export interface NewMapSettings {
  location: NewMapLocation;
  /** Vault-relative, for `folder`; empty is the root. */
  folder: string;
}

export const DEFAULT_NEW_MAP: NewMapSettings = { location: 'current', folder: '' };

/** The `newMap` key of the plugin's data; anything missing or unknown is the default. */
export function parseNewMapSettings(read: unknown): NewMapSettings {
  const source =
    read && typeof read === 'object' ? (read as { newMap?: unknown }).newMap : undefined;
  const value = source && typeof source === 'object' ? (source as Record<string, unknown>) : {};
  const location = NEW_MAP_LOCATIONS.find((choice) => choice === value.location);
  return {
    location: location ?? DEFAULT_NEW_MAP.location,
    folder: typeof value.folder === 'string' ? value.folder : DEFAULT_NEW_MAP.folder,
  };
}

/**
 * The folder for a map made from `from`: the map's ≡ 新規 passes the map, the ribbon and the
 * command the active file. Without a file, `current` falls back to Obsidian's setting.
 */
export function newMapFolder(app: App, settings: NewMapSettings, from: TFile | null): string {
  if (settings.location === 'folder') return normalizePath(settings.folder.trim() || '/');
  if (settings.location === 'current' && from?.parent) return from.parent.path;
  return app.fileManager.getNewFileParent(from?.path ?? '').path;
}

/** Makes the folder and the ones above it when a named folder is not there (yet). */
export async function ensureFolder(app: App, path: string): Promise<void> {
  const parts = normalizePath(path)
    .split('/')
    .filter((part) => part && part !== '.');
  for (let depth = 1; depth <= parts.length; depth++) {
    const at = parts.slice(0, depth).join('/');
    const found = app.vault.getAbstractFileByPath(at);
    if (found instanceof TFolder) continue;
    if (found) throw new Error(`${at} is a file`);
    await app.vault.createFolder(at);
  }
}

/** Characters a file name cannot have on Windows or in a link (`[[name#heading^block|alias]]`). */
const FORBIDDEN = /[\\/:*?"<>|#^[\]]/;

export type NameProblem = 'empty' | 'chars' | 'exists';

/** The note's path for `name` in `folder`, `.md` added unless typed. */
export const notePath = (folder: string, name: string) =>
  normalizePath(`${folder}/${name.trim().replace(/\.md$/i, '')}.md`);

export function nameProblem(app: App, folder: string, name: string): NameProblem | null {
  const base = name.trim().replace(/\.md$/i, '');
  if (!base) return 'empty';
  if (FORBIDDEN.test(base)) return 'chars';
  return app.vault.getAbstractFileByPath(notePath(folder, base)) ? 'exists' : null;
}

/**
 * Asks the name before the note is made, so no untitled note is left behind. The field
 * starts with a free 無題のマップ, selected: Enter makes it, Esc makes nothing.
 */
export function askMapName(app: App, folder: string, suggested: string): Promise<string | null> {
  return new Promise((resolve) => new NameModal(app, folder, suggested, resolve).open());
}

class NameModal extends Modal {
  private answered = false;

  constructor(
    app: App,
    private readonly folder: string,
    private readonly suggested: string,
    private readonly done: (name: string | null) => void,
  ) {
    super(app);
  }

  onOpen() {
    const w = words().plugin;
    this.titleEl.setText(w.nameTitle);
    this.contentEl.addClass('zzmind-name');
    this.contentEl.createEl('p', {
      cls: 'zzmind-name-folder',
      text: w.nameFolder(this.folder === '/' ? '/' : `${this.folder}/`),
    });
    const input = this.contentEl.createEl('input', { type: 'text', value: this.suggested });
    input.setAttribute('aria-label', w.nameTitle);
    const problem = this.contentEl.createEl('p', { cls: 'zzmind-name-problem' });
    const buttons = this.contentEl.createDiv({ cls: 'modal-button-container' });
    const create = buttons.createEl('button', { cls: 'mod-cta', text: w.create });
    buttons.createEl('button', { text: w.cancel }).addEventListener('click', () => this.close());

    const submit = () => {
      const found = nameProblem(this.app, this.folder, input.value);
      if (found) {
        problem.setText(w.nameProblems[found]);
        input.focus();
        return;
      }
      this.answered = true;
      this.done(input.value.trim().replace(/\.md$/i, ''));
      this.close();
    };
    input.addEventListener('input', () => problem.setText(''));
    input.addEventListener('keydown', (event) => {
      // Enter that ends an IME conversion is not the user's Enter.
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      submit();
    });
    create.addEventListener('click', submit);
    input.focus();
    input.select();
  }

  onClose() {
    this.contentEl.empty();
    if (!this.answered) this.done(null);
  }
}
