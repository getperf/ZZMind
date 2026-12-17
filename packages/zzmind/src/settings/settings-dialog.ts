import {
  chooseSetting,
  messagesOf,
  settingItems,
  type AppSettings,
  type SettingItem,
  type SettingsHost,
} from './app-settings';
import './settings-dialog.css';

export interface SettingsDialogOptions {
  /** Where the dialog goes: over the whole window. */
  parent: HTMLElement;
  host: SettingsHost;
  settings: AppSettings;
  /** The host's languages, for 自動; the browser's when omitted. */
  languages?: readonly string[];
  /** Each choice, at once: the host applies and keeps it. There is no OK or cancel. */
  onChange: (next: AppSettings) => void;
  onClose?: () => void;
  /**
   * Where focus goes on close when what had it is gone (≡ 設定…: the menu item went with the
   * menu). The map, so its keys work again without a click.
   */
  fallbackFocus?: () => HTMLElement | null;
}

export interface SettingsDialog {
  close: () => void;
}

/**
 * The settings screen of a host that has no settings of its own (Tauri).
 * Drawn after Obsidian's settings page for a plugin, from the same rows (`settingItems`) that
 * the Obsidian plugin hands to its `Setting`: a heading, then one framed row per item, the name
 * and description on the left and a drop-down on the right. A new language redraws it in that
 * language at once. Closes with ×, Esc or a click outside, and gives focus back to where it was.
 */
export function openSettingsDialog(options: SettingsDialogOptions): SettingsDialog {
  const owner = options.parent.ownerDocument;
  const returnTo = owner.activeElement as HTMLElement | null;
  let settings = options.settings;
  let closed = false;

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) => {
    const node = owner.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const backdrop = el('div', 'mm-settings-backdrop');
  const dialog = el('div', 'mm-settings');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'mm-settings-title');
  const header = el('div', 'mm-settings-header');
  const title = el('h2', 'mm-settings-title');
  title.id = 'mm-settings-title';
  const closeButton = el('button', 'mm-settings-close', '×');
  closeButton.type = 'button';
  header.append(title, closeButton);
  const body = el('div', 'mm-settings-body');

  /** The words and rows, drawn again when the language changes; focus stays on its row. */
  const draw = (focusKey?: string) => {
    const m = messagesOf(settings, options.languages);
    title.textContent = m.settings.title;
    closeButton.setAttribute('aria-label', m.settings.close);
    body.replaceChildren(el('h3', 'mm-settings-heading', m.settings.heading));
    for (const item of settingItems(m, options.host)) body.append(row(item));
    if (focusKey) body.querySelector<HTMLElement>(`select[data-key="${focusKey}"]`)?.focus();
  };

  const row = (item: SettingItem) => {
    const line = el('div', 'mm-setting-item');
    const info = el('div', 'mm-setting-info');
    const nameId = `mm-setting-${item.key}`;
    const name = el('div', 'mm-setting-name', item.name);
    name.id = nameId;
    info.append(name, el('div', 'mm-setting-description', item.description));
    const select = el('select', 'mm-setting-select');
    select.setAttribute('aria-labelledby', nameId);
    select.dataset.key = item.key;
    for (const choice of item.choices) {
      const option = el('option', undefined, choice.label);
      option.value = choice.value;
      select.append(option);
    }
    select.value = settings[item.key];
    select.addEventListener('change', () => {
      const next = chooseSetting(settings, item.key, select.value);
      if (next === settings) return;
      const relabel = next.language !== settings.language;
      settings = next;
      options.onChange(next);
      if (relabel) draw(item.key);
    });
    const control = el('div', 'mm-setting-control');
    control.append(select);
    line.append(info, control);
    return line;
  };
  draw();
  dialog.append(header, body);
  backdrop.append(dialog);

  const close = () => {
    if (closed) return;
    closed = true;
    backdrop.remove();
    const back =
      returnTo?.isConnected && returnTo !== owner.body ? returnTo : options.fallbackFocus?.();
    back?.focus();
    options.onClose?.();
  };
  closeButton.addEventListener('click', close);
  backdrop.addEventListener('mousedown', (event) => {
    if (event.target === backdrop) close();
  });
  // Keys stay in the dialog: the map's keys do not run under it. Tab goes round its controls.
  dialog.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const stops = [...dialog.querySelectorAll<HTMLElement>('select, button')];
    const at = stops.indexOf(owner.activeElement as HTMLElement);
    const next = (at + (event.shiftKey ? -1 : 1) + stops.length) % stops.length;
    event.preventDefault();
    stops[next]?.focus();
  });

  options.parent.append(backdrop);
  (dialog.querySelector<HTMLElement>('select') ?? closeButton).focus();
  return { close };
}
