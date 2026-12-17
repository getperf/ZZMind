import { PluginSettingTab, Setting, type App, type Plugin } from 'obsidian';
import {
  type AppSettings,
  chooseSetting,
  parseAppSettings,
  settingItems,
  storeAppSettings,
  type ThemeSource,
} from 'zzmind';
import {
  NEW_MAP_LOCATIONS,
  parseNewMapSettings,
  type NewMapLocation,
  type NewMapSettings,
} from './new-map';
import { words } from './words';

/**
 * The app settings in Obsidian: kept in the plugin's data
 * (Obsidian writes it to the plugin's data.json), shown on the plugin's settings page. Each
 * change goes at once to every open map view and to the maps in notes.
 */
export class AppSettingsStore {
  private read: unknown = null;
  private settings: AppSettings = parseAppSettings(null);
  /** Where new maps go: the plugin's own, kept beside the app settings under `newMap`. */
  private newMapSettings: NewMapSettings = parseNewMapSettings(null);
  /** Making and editing maps as notes, under `editing`; on unless turned off. */
  private editingOn = true;
  private readonly listeners = new Set<(settings: AppSettings) => void>();

  constructor(private readonly plugin: Plugin) {}

  async load() {
    this.read = await this.plugin.loadData().catch(() => null);
    this.settings = parseAppSettings(this.read);
    this.newMapSettings = parseNewMapSettings(this.read);
    const editing = (this.read as { editing?: unknown } | null)?.editing;
    this.editingOn = typeof editing === 'boolean' ? editing : true;
  }

  newMap(): NewMapSettings {
    return this.newMapSettings;
  }

  async setNewMap(next: NewMapSettings) {
    this.newMapSettings = next;
    const read = this.read && typeof this.read === 'object' ? this.read : {};
    this.read = { ...read, newMap: { ...next } };
    await this.plugin.saveData(this.read);
  }

  editing(): boolean {
    return this.editingOn;
  }

  async setEditing(on: boolean) {
    this.editingOn = on;
    const read = this.read && typeof this.read === 'object' ? this.read : {};
    this.read = { ...read, editing: on };
    await this.plugin.saveData(this.read);
  }

  get(): AppSettings {
    return this.settings;
  }

  async set(next: AppSettings) {
    this.settings = next;
    this.listeners.forEach((listener) => listener(next));
    this.read = storeAppSettings(this.read, next);
    await this.plugin.saveData(this.read);
  }

  /** Calls `listener` on each change; returns the unsubscribe. */
  subscribe(listener: (settings: AppSettings) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

/** What the settings page asks of the plugin: to turn editing in notes on or off. */
export interface FeatureHost {
  setEditing: (on: boolean) => Promise<void>;
}

/**
 * The plugin's page in Obsidian's settings. First its two features: editing in notes,
 * which can be turned off, and the code blocks, always on. Then where new maps go (only while
 * editing is on), then the display rows the Tauri settings screen draws too (`settingItems`),
 * each with a drop-down. No language row: the words follow Obsidian's language.
 */
export class MindMapSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    plugin: Plugin,
    private readonly store: AppSettingsStore,
    private readonly features: FeatureHost,
  ) {
    super(app, plugin);
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();
    this.displayFeatures();
    if (this.store.editing()) this.displayNewMap();
    this.displayLook();
  }

  /** The two features, each a row of the same shape; the code blocks' toggle cannot change. */
  private displayFeatures() {
    const { containerEl } = this;
    const w = words().plugin;
    new Setting(containerEl).setName(w.featuresHeading).setHeading();
    new Setting(containerEl)
      .setName(w.editing.name)
      .setDesc(w.editing.description)
      .addToggle((toggle) =>
        toggle.setValue(this.store.editing()).onChange(async (on) => {
          await this.features.setEditing(on);
          this.display();
        }),
      );
    new Setting(containerEl)
      .setName(w.blocks.name)
      .setDesc(w.blocks.description)
      .addToggle((toggle) => toggle.setValue(true).setDisabled(true));
  }

  private displayLook() {
    const { containerEl } = this;
    const m = words().editor;
    new Setting(containerEl).setName(m.settings.heading).setHeading();
    for (const item of settingItems(m, 'obsidian')) {
      new Setting(containerEl)
        .setName(item.name)
        .setDesc(item.description)
        .addDropdown((dropdown) => {
          for (const choice of item.choices) dropdown.addOption(choice.value, choice.label);
          dropdown.setValue(this.store.get()[item.key]);
          dropdown.onChange((value) => {
            const next = chooseSetting(this.store.get(), item.key, value);
            if (next !== this.store.get()) void this.store.set(next);
          });
        });
    }
  }

  /** Where new maps go; the folder row only matters for a named folder. */
  private displayNewMap() {
    const { containerEl, store } = this;
    const w = words().plugin;
    new Setting(containerEl).setName(w.newMapHeading).setHeading();
    new Setting(containerEl)
      .setName(w.location.name)
      .setDesc(w.location.description)
      .addDropdown((dropdown) => {
        for (const value of NEW_MAP_LOCATIONS) dropdown.addOption(value, w.location.choices[value]);
        dropdown.setValue(store.newMap().location);
        dropdown.onChange(async (value) => {
          await store.setNewMap({ ...store.newMap(), location: value as NewMapLocation });
          this.display();
        });
      });
    if (store.newMap().location !== 'folder') return;
    new Setting(containerEl)
      .setName(w.folder.name)
      .setDesc(w.folder.description)
      .addText((text) =>
        text
          .setPlaceholder(w.folder.placeholder)
          .setValue(store.newMap().folder)
          .onChange((value) => void store.setNewMap({ ...store.newMap(), folder: value })),
      );
  }
}

/**
 * 自動 in Obsidian follows Obsidian's own light or dark, not Windows. While the map's light or
 * dark is Obsidian's, its surfaces, text and lines take the theme's colours (the editor's
 * theme.css); selection and emphasis stay the map's own.
 */
export function obsidianThemeSource(app: App, owner: Document): ThemeSource {
  return {
    dark: () => owner.body.classList.contains('theme-dark'),
    colors: true,
    watch(changed) {
      // Obsidian triggers css-change when it switches between light and dark.
      const ref = app.workspace.on('css-change', changed);
      return () => app.workspace.offref(ref);
    },
  };
}

/**
 * ≡ 設定… in a map: Obsidian's settings, at this plugin's page. Neither call is in Obsidian's
 * published API (many plugins use them); without them nothing happens but a notice, and the
 * page is still reached from Obsidian's settings.
 */
export function openPluginSettings(app: App, pluginId: string): boolean {
  const setting = (
    app as unknown as { setting?: { open?: () => void; openTabById?: (id: string) => void } }
  ).setting;
  if (typeof setting?.open !== 'function') return false;
  setting.open();
  setting.openTabById?.(pluginId);
  return true;
}
