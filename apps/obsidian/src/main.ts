import { Notice, Plugin, TFile, TFolder, WorkspaceLeaf, type ViewState } from 'obsidian';
import { serializePersistent } from 'zzmind';
import { registerMapBlocks } from './code-block';
import { freeNotePath } from './obsidian-platform';
import {
  AppSettingsStore,
  type FeatureHost,
  MindMapSettingTab,
  openPluginSettings,
} from './settings';
import { registerMapIcon } from './icon';
import { askMapName, ensureFolder, newMapFolder, notePath } from './new-map';
import { MAP_ICON, MindMapView, VIEW_TYPE, type ViewHost } from './view';
import { words } from './words';
import './view.css';

/** A note is a map when its front matter has the `mindmap` key (src/core/persistent-format.ts). */
function isMapNote(plugin: Plugin, file: TFile) {
  const frontmatter = plugin.app.metadataCache.getFileCache(file)?.frontmatter;
  return frontmatter !== undefined && Object.prototype.hasOwnProperty.call(frontmatter, 'mindmap');
}

export default class ZZMindPlugin extends Plugin implements ViewHost, FeatureHost {
  /** Leaves where the user chose Markdown for a map note: auto-open leaves that file alone there. */
  private markdownChosen = new WeakMap<WorkspaceLeaf, string>();
  /** The app settings, read before any map is drawn. */
  readonly settings = new AppSettingsStore(this);
  /** The ribbon's 新しいマインドマップ: there only while editing in notes is on. */
  private ribbon: HTMLElement | null = null;

  /**
   * The ribbon button is added or taken away, not hidden: Obsidian shows each ribbon button
   * again by its own "hidden" list whenever it redraws the ribbon (as when the layout loads), so
   * a button hidden by the plugin comes back. Taking it away uses the ribbon's
   * `removeRibbonAction`, which `Plugin.addRibbonIcon` uses on unload but is not in the
   * published API; without it the button is only detached.
   */
  private showRibbon(on: boolean) {
    const { plugin: w } = words();
    if (on && !this.ribbon) {
      this.ribbon = this.addRibbonIcon(MAP_ICON, w.newMap, () =>
        this.newMap(this.app.workspace.getActiveFile()),
      );
    } else if (!on && this.ribbon) {
      const ribbon = (
        this.app.workspace as unknown as {
          leftRibbon?: { removeRibbonAction?: (id: string) => void };
        }
      ).leftRibbon;
      ribbon?.removeRibbonAction?.(`${this.manifest.id}:${w.newMap}`);
      this.ribbon.detach();
      this.ribbon = null;
    }
  }

  async onload() {
    // Before the ribbon, the menus and the view's tab ask for it.
    registerMapIcon(MAP_ICON);
    // Obsidian's language: commands and menus are named once here.
    const { plugin: w } = words();
    await this.settings.load();
    this.addSettingTab(new MindMapSettingTab(this.app, this, this.settings, this));
    this.registerView(VIEW_TYPE, (leaf) => new MindMapView(leaf, this));
    // Maps pasted into notes as code blocks, to look at: always on.
    registerMapBlocks(this, this.settings);

    // Everything below is editing in notes, which the settings can turn off. The commands
    // and menu items ask each time, so they go and come back without a reload.
    const editing = () => this.settings.editing();
    this.addCommand({
      id: 'new-mindmap',
      name: w.newMap,
      checkCallback: (checking) => {
        if (!editing()) return false;
        if (!checking) void this.newMap(this.app.workspace.getActiveFile());
        return true;
      },
    });
    this.showRibbon(editing());
    this.addCommand({
      id: 'open-as-mindmap',
      name: w.openAsMap,
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!editing() || !file || file.extension !== 'md') return false;
        if (!checking) void this.openMap(this.app.workspace.getLeaf(false), file);
        return true;
      },
    });
    this.addCommand({
      id: 'open-as-markdown',
      name: w.openAsMarkdown,
      checkCallback: (checking) => {
        const leaf = this.app.workspace.getActiveViewOfType(MindMapView)?.leaf;
        const file = this.app.workspace.getActiveFile();
        if (!editing() || !leaf || !file) return false;
        if (!checking) void this.openMarkdown(leaf, file);
        return true;
      },
    });
    this.registerEvent(
      this.app.workspace.on('file-menu', (menu, file, _source, leaf) => {
        if (!editing()) return;
        if (file instanceof TFolder) {
          menu.addItem((item) =>
            item
              .setTitle(w.newMap)
              .setIcon(MAP_ICON)
              .onClick(() => void this.newMapIn(file)),
          );
          return;
        }
        if (!(file instanceof TFile) || file.extension !== 'md') return;
        // In a map's own ⋮ menu (onPaneMenu), the way back to the text.
        if (leaf?.view instanceof MindMapView) {
          menu.addItem((item) =>
            item
              .setTitle(w.openAsMarkdown)
              .setIcon('file-text')
              .onClick(() => void this.openMarkdown(leaf, file)),
          );
          return;
        }
        menu.addItem((item) =>
          item
            .setTitle(w.openAsMap)
            .setIcon(MAP_ICON)
            .onClick(() => void this.openMap(leaf ?? this.app.workspace.getLeaf(false), file)),
        );
      }),
    );
    this.redirectMapNotes();
    // Map tabs restored from the last layout, when editing was turned off: back to text.
    this.app.workspace.onLayoutReady(() => {
      if (!editing()) void this.closeMaps();
    });
  }

  /** The settings' 「ノートで作成・編集」: takes effect at once, no reload. */
  async setEditing(on: boolean) {
    await this.settings.setEditing(on);
    this.showRibbon(on);
    if (!on) await this.closeMaps();
  }

  /** Every open map, shown as its note's text; each saves what is unsaved as it leaves. */
  private async closeMaps() {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
      const file = leaf.view instanceof MindMapView ? leaf.view.file : null;
      if (file) await leaf.setViewState({ type: 'markdown', state: { file: file.path } });
    }
  }

  /**
   * Auto-open, like a Kanban board: every way a note is shown (file explorer, quick switcher,
   * links, other plugins' navigators, restoring the layout) ends in `leaf.setViewState` with the
   * Markdown view. For a note with `mindmap` in its front matter, that call asks for the map
   * view instead, so the leaf never shows the text first and no event or focus is relied on.
   * Any other note is never touched.
   */
  private redirectMapNotes() {
    type SetViewState = (this: WorkspaceLeaf, state: ViewState, result?: unknown) => Promise<void>;
    const proto = WorkspaceLeaf.prototype as unknown as { setViewState: SetViewState };
    const original = proto.setViewState;
    let enabled = true;
    const viewStateFor = (leaf: WorkspaceLeaf, state: ViewState) => this.viewStateFor(leaf, state);
    const patched: SetViewState = function (state, result) {
      return original.call(this, enabled ? viewStateFor(this, state) : state, result);
    };
    proto.setViewState = patched;
    this.register(() => {
      enabled = false;
      // Another plugin may have wrapped it since; then this one stays in its chain, disabled.
      if (proto.setViewState === patched) proto.setViewState = original;
    });
  }

  private viewStateFor(leaf: WorkspaceLeaf, state: ViewState): ViewState {
    const path = state.state?.file;
    if (!this.settings.editing()) return state;
    if (state.type !== 'markdown' || typeof path !== 'string') return state;
    const chosen = this.markdownChosen.get(leaf);
    if (chosen === path) return state;
    if (chosen !== undefined) this.markdownChosen.delete(leaf);
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile) || !isMapNote(this, file)) return state;
    return { ...state, type: VIEW_TYPE, state: { file: path } };
  }

  /** ≡ 設定… in a map view. */
  openSettings() {
    if (!openPluginSettings(this.app, this.manifest.id)) new Notice(words().plugin.settingsFailed);
  }

  /**
   * A note with `mindmap: 1` and one root, as the editor's 新規 has; not opened. It goes where
   * the plugin's setting says, named by the user first; null when they cancel.
   */
  async createMap(from: TFile | null): Promise<TFile | null> {
    return this.createMapIn(newMapFolder(this.app, this.settings.newMap(), from));
  }

  private async createMapIn(folder: string): Promise<TFile | null> {
    const { plugin: w, editor: m } = words();
    const suggested = freeNotePath(this.app, folder, w.newMapName)
      .split('/')
      .pop()!
      .replace(/\.md$/, '');
    const name = await askMapName(this.app, folder, suggested);
    if (name === null) return null;
    await ensureFolder(this.app, folder);
    const text = serializePersistent({ id: '1', text: m.document.center, children: [] }, {});
    return this.app.vault.create(notePath(folder, name), text);
  }

  /** 新しいマインドマップ from the command palette or the ribbon. */
  private async newMap(from: TFile | null) {
    await this.openNew(await this.createMap(from));
  }

  /** 新しいマインドマップ from a folder's menu: in that folder, whatever the setting. */
  private async newMapIn(folder: TFolder) {
    await this.openNew(await this.createMapIn(folder.path));
  }

  /** In the active tab, unless that holds a map with unsaved changes: then a new tab. */
  private async openNew(file: TFile | null) {
    if (!file) return;
    const active = this.app.workspace.getActiveViewOfType(MindMapView);
    const leaf = this.app.workspace.getLeaf(active?.handle?.isDirty() ? 'tab' : false);
    await this.openMap(leaf, file);
  }

  /** In the given leaf, like switching a note between reading and editing. */
  async openMap(leaf: WorkspaceLeaf, file: TFile) {
    this.markdownChosen.delete(leaf);
    await leaf.setViewState({ type: VIEW_TYPE, state: { file: file.path }, active: true });
  }

  async openMarkdown(leaf: WorkspaceLeaf, file: TFile) {
    this.markdownChosen.set(leaf, file.path);
    await leaf.setViewState({ type: 'markdown', state: { file: file.path }, active: true });
  }
}
