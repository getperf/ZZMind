import { MarkdownRenderChild, Modal, Scope, type App, type Plugin } from 'obsidian';
import {
  BLOCK_LANGUAGE,
  createBrowserTextMeasurer,
  errorText,
  type MapViewerHandle,
  markTheme,
  type MeasureText,
  mountMapViewer,
  type ViewerState,
} from 'zzmind';
import { obsidianThemeSource, type AppSettingsStore } from './settings';
import { obsidianLanguages, words } from './words';

/**
 * The share of the pane a block may take when its map is large: enough to read
 * a part of it, leaving the note around it in view. Never below the viewer's own top (480px).
 */
const PANE_SHARE = 0.65;

/**
 * Maps pasted into notes: a code block of
 * BLOCK_LANGUAGE is shown as a map to look at and fold. Nothing is written back to the note.
 */
export function registerMapBlocks(plugin: Plugin, settings: AppSettingsStore): void {
  /** One text measurer per window: the main one and any popped-out ones. */
  const measurers = new WeakMap<Document, Promise<MeasureText>>();
  const measurerFor = (owner: Document) => {
    let measurer = measurers.get(owner);
    if (!measurer) {
      measurer = createBrowserTextMeasurer(owner);
      measurers.set(owner, measurer);
    }
    return measurer;
  };

  plugin.registerMarkdownCodeBlockProcessor(BLOCK_LANGUAGE, async (source, el, ctx) => {
    el.addClass('zzmind-block');
    keepFromEditor(el);
    const child = new MapBlockChild(el, plugin.app, settings);
    child.register(claimKeys(plugin.app, el));
    ctx.addChild(child);
    const measureText = await measurerFor(el.ownerDocument);
    child.show(source, measureText);
  });
}

/**
 * In live preview a click on a rendered block moves the cursor into it and shows its source.
 * The map takes the click itself: presses stay inside the block, so the editor never sees them.
 * The source opens from the `</>` button Obsidian puts at the block's top right. A wheel the map
 * used (to zoom) stays inside too, so Ctrl+wheel does not also zoom Obsidian.
 */
function keepFromEditor(el: HTMLElement) {
  // Keys too: the note's editor (CodeMirror) listens above the block, and its own Ctrl+Z
  // would undo the note while focus is in the map.
  for (const type of [
    'mousedown',
    'pointerdown',
    'click',
    'dblclick',
    'keydown',
    'keyup',
    'keypress',
    'beforeinput',
  ] as const) {
    el.addEventListener(type, (event) => event.stopPropagation());
  }
  // Ctrl+Z, Ctrl+X, Ctrl+V and the like reach the note also through the app's menu (undo, cut,
  // paste), which acts when the page leaves the key unhandled. The map has no Ctrl keys, so
  // they are all handled here, except Ctrl+C, which only copies.
  el.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() !== 'c') event.preventDefault();
  });
  el.addEventListener('wheel', (event) => {
    if (event.defaultPrevented) event.stopPropagation();
  });
}

/**
 * The map's keys (the editor's view keys). Obsidian
 * sees a key before the page does: Esc there took focus back to the note, so the map's own Esc
 * (bring back the view) never ran, and Ctrl+B made the note's text bold although focus was in
 * the map. While focus is in the block, a scope without a parent takes every key and lets it
 * through to the map (a handler returning true): no Obsidian hotkey runs, so nothing changes the
 * note. Esc, with no view to bring back, leaves the map, and Obsidian's keys work again.
 */
function claimKeys(app: App, el: HTMLElement): () => void {
  const scope = new Scope();
  scope.register(null, null, () => true);
  let pushed = false;
  const release = () => {
    if (pushed) app.keymap.popScope(scope);
    pushed = false;
  };
  el.addEventListener('focusin', () => {
    if (!pushed) app.keymap.pushScope(scope);
    pushed = true;
  });
  el.addEventListener('focusout', (event) => {
    if (!el.contains(event.relatedTarget as Node | null)) release();
  });
  return release;
}

/** Ties the map to the rendered block: it goes when Obsidian drops or re-renders the block. */
class MapBlockChild extends MarkdownRenderChild {
  private handle: MapViewerHandle | null = null;
  private unloaded = false;

  constructor(
    containerEl: HTMLElement,
    private readonly app: App,
    private readonly settings: AppSettingsStore,
  ) {
    super(containerEl);
  }

  show(source: string, measureText: MeasureText) {
    if (this.unloaded) return;
    const el = this.containerEl;
    const container = el.createDiv({ cls: 'zzmind-block-map' });
    followSettings(this, this.app, container, this.settings, () => this.handle);
    try {
      this.handle = mountMapViewer(container, {
        text: source,
        measureText,
        appSettings: this.settings.get(),
        languages: obsidianLanguages(),
        // Read once the block is in the page: the pane it is shown in.
        maxHeight: () => {
          const pane = el.closest<HTMLElement>('.view-content')?.clientHeight;
          const height = pane || el.ownerDocument.defaultView?.innerHeight || 0;
          return Math.round(height * PANE_SHARE);
        },
        // Enter or the button at the top right: what the block shows now, larger.
        onExpand: (state) =>
          new MapModal(this.app, this.settings, source, measureText, state).open(),
      });
    } catch (error) {
      container.remove();
      this.showFailure(source, error);
    }
  }

  /** Not a map: say why, and show the text as the code it is. */
  private showFailure(source: string, error: unknown) {
    const box = this.containerEl.createDiv({ cls: 'zzmind-block-failure' });
    const { plugin: w, editor: m } = words();
    box.createEl('p', { text: w.blockFailed(errorText(m, error, String(error))) });
    box.createEl('pre').createEl('code', { text: source });
  }

  onunload() {
    this.unloaded = true;
    this.handle?.dispose();
    this.handle = null;
  }
}

/**
 * 大きく表示: the block's map in a modal over most
 * of the window, starting from what the block showed. Nothing goes back to the block. Esc
 * brings back the view first, as in the block; with nothing to bring back it closes the modal.
 */
class MapModal extends Modal {
  private handle: MapViewerHandle | null = null;
  private releaseKeys: (() => void) | null = null;
  private unfollow: (() => void) | null = null;

  constructor(
    app: App,
    private readonly settings: AppSettingsStore,
    private readonly source: string,
    private readonly measureText: MeasureText,
    private readonly state: ViewerState,
  ) {
    super(app);
  }

  onOpen() {
    this.modalEl.addClass('zzmind-modal');
    this.contentEl.addClass('zzmind-modal-content');
    // As in the block: while the map has focus every key is the map's, and none reach the note.
    keepFromEditor(this.contentEl);
    this.releaseKeys = claimKeys(this.app, this.contentEl);
    const container = this.contentEl.createDiv({ cls: 'zzmind-modal-map' });
    this.unfollow = follow(this.app, container, this.settings, () => this.handle);
    try {
      this.handle = mountMapViewer(container, {
        text: this.source,
        measureText: this.measureText,
        appSettings: this.settings.get(),
        languages: obsidianLanguages(),
        fill: true,
        initial: this.state,
        autoFocus: true,
        onLeave: () => this.close(),
      });
    } catch {
      // The block mounted from the same text, so this does not happen; close rather than hang.
      this.close();
    }
  }

  onClose() {
    // First, so Obsidian's keys are back whatever happens next.
    this.releaseKeys?.();
    this.releaseKeys = null;
    this.unfollow?.();
    this.unfollow = null;
    this.handle?.dispose();
    this.handle = null;
    this.contentEl.empty();
  }
}

/**
 * A map in a note follows the app settings as a map view does:
 * the emphasis hue at once, and the theme mark for the dark styles to come.
 */
function follow(
  app: App,
  container: HTMLElement,
  settings: AppSettingsStore,
  handle: () => MapViewerHandle | null,
): () => void {
  const theme = markTheme(
    container,
    obsidianThemeSource(app, container.ownerDocument),
    settings.get().theme,
  );
  const unsubscribe = settings.subscribe((next) => {
    handle()?.setAppSettings(next);
    theme.set(next.theme);
  });
  return () => {
    unsubscribe();
    theme.dispose();
  };
}

/** For a block: stops following when Obsidian drops the block. */
function followSettings(
  child: MarkdownRenderChild,
  app: App,
  container: HTMLElement,
  settings: AppSettingsStore,
  handle: () => MapViewerHandle | null,
) {
  child.register(follow(app, container, settings, handle));
}
