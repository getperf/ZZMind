import {
  FileView,
  Platform,
  Scope,
  TFile,
  type Menu,
  type Modifier,
  WorkspaceLeaf,
} from 'obsidian';
import { keepSaved, markTheme, type MindMapHandle, startEditor } from 'zzmind';
import { createObsidianPlatform, vaultDocument } from './obsidian-platform';
import { obsidianThemeSource, type AppSettingsStore } from './settings';
import { obsidianLanguages, words } from './words';

/** The map note's editing view: a note with `mindmap` in its front matter, opened as a map. */
export const VIEW_TYPE = 'zzmind';

/**
 * The map's icon: the ribbon, the file menu and the view's tab. The ZZMind mark, added by
 * the plugin on load (src/icon.ts); before it was Lucide's `brain-circuit`.
 */
export const MAP_ICON = 'zzmind';

/**
 * Keys the editor needs that Obsidian also binds by default (checked on 1.8.9: F2 renames the
 * file). Mod+S and Mod+O stay Obsidian's: the map saves and opens from its ≡ menu. Only while
 * the map view is focused.
 */
const CLAIMED: [Modifier[], string][] = [
  [[], 'F2'],
  [['Mod'], 'Enter'],
  [['Mod'], 'z'],
  [['Mod'], 'y'],
  [['Mod', 'Shift'], 'z'],
  // Search in the map.
  [['Mod'], 'f'],
];

/** The view asks the plugin to switch its leaf; the plugin keeps which leaf wants what. */
export interface ViewHost {
  openMap: (leaf: WorkspaceLeaf, file: TFile) => Promise<void>;
  openMarkdown: (leaf: WorkspaceLeaf, file: TFile) => Promise<void>;
  /** A new map note next to `from` (or where Obsidian puts new notes). */
  createMap: (from: TFile | null) => Promise<TFile | null>;
  /** The app settings, applied to the map and followed while it is open. */
  readonly settings: AppSettingsStore;
  /** ≡ 設定…: Obsidian's settings at the plugin's page. */
  openSettings: () => void;
}

export class MindMapView extends FileView {
  handle: MindMapHandle | null = null;
  private autosave: { cancel: () => void } | null = null;
  /** Stops following the app settings and the theme. */
  private unfollow: (() => void) | null = null;
  private loading = 0;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly host: ViewHost,
  ) {
    super(leaf);
    // A handler that returns true lets the key through to the page (the editor's own handler)
    // while Obsidian's parent scope never sees it.
    this.scope = new Scope(this.app.scope);
    for (const [modifiers, key] of CLAIMED) this.scope.register(modifiers, key, () => true);
  }

  getViewType() {
    return VIEW_TYPE;
  }
  getDisplayText() {
    return this.file?.basename ?? words().plugin.viewName;
  }
  getIcon() {
    return MAP_ICON;
  }
  /**
   * No file is taken over by navigation: opening another note in this leaf (file explorer, link,
   * quick switcher) goes back to Obsidian's own view for it. A map opens only through the plugin,
   * which sets this view type explicitly.
   */
  canAcceptExtension(_extension: string) {
    return false;
  }

  async onLoadFile(file: TFile) {
    const load = ++this.loading;
    const text = await this.app.vault.read(file);
    if (load !== this.loading) return;
    this.unmount();
    this.contentEl.addClass('zzmind-view');
    const container = this.contentEl.createDiv({ cls: 'zzmind-root' });
    const settings = this.host.settings;
    const theme = markTheme(
      container,
      obsidianThemeSource(this.app, container.ownerDocument),
      settings.get().theme,
    );
    this.handle = await startEditor(container, {
      platform: {
        ...createObsidianPlatform({
          app: this.app,
          owner: container.ownerDocument,
          current: () => this.file,
          openInView: (next) => void this.host.openMap(this.leaf, next),
          createMap: () => this.host.createMap(this.file),
        }),
        // No Ctrl+,: in Obsidian it opens Obsidian's settings, which hold this page too.
        settings: { open: () => this.host.openSettings() },
      },
      appSettings: settings.get(),
      languages: obsidianLanguages(),
      file: vaultDocument(file, text),
    });
    if (load !== this.loading) {
      theme.dispose();
      return;
    }
    const handle = this.handle;
    const unsubscribe = settings.subscribe((next) => {
      handle?.setAppSettings(next);
      theme.set(next.theme);
    });
    this.unfollow = () => {
      unsubscribe();
      theme.dispose();
    };
    // Like a note: each change is written to the file a moment later, without ≡ → 保存.
    if (!this.handle) this.showFailure(container, file);
    else this.autosave = keepSaved(this.handle);
  }

  /** startEditor left its message in the container; offer the way back to the note. */
  private showFailure(container: HTMLElement, file: TFile) {
    const message = container.textContent ?? '';
    container.empty();
    container.addClass('zzmind-failure');
    const w = words().plugin;
    container.createEl('p', { text: w.openFailed });
    container.createEl('p', { cls: 'zzmind-failure-detail', text: message });
    container
      .createEl('button', { cls: 'mod-cta', text: w.openAsMarkdown })
      .addEventListener('click', () => void this.host.openMarkdown(this.leaf, file));
  }

  /**
   * The ⋮ menu as a note's: the file items Obsidian and plugins add (file-menu), with Markdown
   * で開く from this plugin. ItemView's own items are left out: on desktop they are only 右に分割
   * and 下に分割, which a map does not need; a phone gets back its close and pin.
   */
  onPaneMenu(menu: Menu, source: string) {
    if (Platform.isPhone && source === 'more-options') {
      const w = words().plugin;
      menu.addItem((item) =>
        item
          .setSection('close')
          .setTitle(w.close)
          .setIcon('lucide-x')
          .onClick(() => this.leaf.detach()),
      );
      menu.addItem((item) =>
        item
          .setSection('action')
          .setTitle(this.leaf.getViewState().pinned ? w.unpin : w.pin)
          .setIcon('lucide-pin')
          .onClick(() => this.leaf.togglePinned()),
      );
    }
    if (this.file) this.app.workspace.trigger('file-menu', menu, this.file, source, this.leaf);
  }

  /** Renamed or moved in Obsidian: the map shows the new name (it still saves to the file). */
  async onRename(file: TFile) {
    await super.onRename(file);
    this.handle?.setFileName(file.name);
  }

  async onUnloadFile() {
    this.loading++;
    await this.saveAndUnmount();
  }

  async onClose() {
    this.loading++;
    await this.saveAndUnmount();
  }

  /**
   * Leaving the file (closing the tab, Markdown で開く, another note in this tab): what is unsaved,
   * including the text being typed, is written first. A file changed outside is not written over.
   */
  private async saveAndUnmount() {
    const handle = this.handle;
    this.autosave?.cancel();
    this.autosave = null;
    if (handle) await handle.save({ commitDraft: true }).catch(() => 'failed');
    if (this.handle === handle) this.unmount();
  }

  private unmount() {
    this.unfollow?.();
    this.unfollow = null;
    this.autosave?.cancel();
    this.autosave = null;
    this.handle?.dispose();
    this.handle = null;
    this.contentEl.empty();
  }
}
