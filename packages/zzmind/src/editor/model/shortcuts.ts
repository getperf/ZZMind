import type { Messages } from '../../i18n/messages';

export type ToolbarAction =
  | 'child'
  | 'sibling'
  | 'sibling-before'
  | 'edit'
  | 'fold'
  | 'highlight'
  | 'duplicate'
  | 'cut'
  | 'copy'
  | 'copy-markdown'
  | 'copy-block'
  | 'delete'
  | 'undo'
  | 'redo'
  | 'fit'
  | 'fit-branch'
  | 'root'
  | 'focus'
  | 'expand-all'
  | 'help'
  | 'search'
  | ExpandAction;

/** Digit N opens the selected branch N levels deep (see the `expand-to` command). */
export type ExpandAction = `expand-${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`;
const EXPAND_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
export const isExpand = (action: ToolbarAction): action is ExpandAction =>
  action.startsWith('expand-');
export const expandLevel = (action: ExpandAction): number => Number(action.slice('expand-'.length));

interface KeyCombo {
  /** `KeyboardEvent.key`; letters match either case. */
  key: string;
  /** 'any' for a character whose Shift depends on the keyboard layout, such as `?`. */
  shift?: boolean | 'any';
  /** Ctrl, or Cmd on macOS. */
  mod?: boolean;
}

export interface Shortcut {
  action: ToolbarAction;
  keys: KeyCombo[];
  /** Left out of the help line, which lists it under a combined hint instead. */
  hidden?: boolean;
  /** Key shown on buttons when `keys` is empty because something else handles it. */
  hint?: string;
}

/**
 * The single list of map shortcuts. The key handler, the menus and the help line all read it, so
 * a key is changed in one place. Their words are the dictionary's (`actionLabel`).
 */
export const SHORTCUTS: readonly Shortcut[] = [
  { action: 'child', keys: [{ key: 'Tab' }] },
  { action: 'sibling', keys: [{ key: 'Enter' }] },
  { action: 'sibling-before', keys: [{ key: 'Tab', shift: true }] },
  // Ctrl+Enter also commits inside the textarea, so the same key enters and leaves editing.
  {
    action: 'edit',
    keys: [{ key: 'F2' }, { key: 'Enter', mod: true }],
  },
  { action: 'delete', keys: [{ key: 'Delete' }] },
  { action: 'duplicate', keys: [] },
  // Ctrl+X and Ctrl+C are the cut and copy events (interactions/clipboard.ts), not a key here: the menu only shows it.
  { action: 'cut', keys: [], hint: 'Ctrl+X' },
  { action: 'copy', keys: [], hint: 'Ctrl+C' },
  { action: 'copy-markdown', keys: [] },
  // A code block for an Obsidian note: the plugin shows it as a map.
  { action: 'copy-block', keys: [] },
  { action: 'undo', keys: [{ key: 'z', mod: true }] },
  {
    action: 'redo',
    keys: [
      { key: 'y', mod: true },
      { key: 'z', mod: true, shift: true },
    ],
  },
  { action: 'fold', keys: [{ key: ' ' }] },
  // Ctrl+B as for bold in editors; on a multi-selection it acts on all the picked nodes.
  { action: 'highlight', keys: [{ key: 'b', mod: true }] },
  { action: 'focus', keys: [{ key: ' ', shift: true }] },
  ...EXPAND_LEVELS.map((level): Shortcut => ({
    action: `expand-${level}`,
    keys: [{ key: String(level) }],
    hidden: true,
  })),
  // 0 after the level digits: no depth limit.
  { action: 'expand-all', keys: [{ key: '0' }], hidden: true },
  { action: 'root', keys: [{ key: 'Home' }] },
  { action: 'fit-branch', keys: [{ key: 'z' }] },
  { action: 'fit', keys: [{ key: 'z', shift: true }] },
  { action: 'help', keys: [{ key: '?', shift: 'any' }] },
  // Search in the map: the document, folded branches too, not the browser's find.
  { action: 'search', keys: [{ key: 'f', mod: true }] },
];

/** Moves handled by the key handler itself, listed for the help line. */
const moveHints = (m: Messages): [string, string][] => [
  ['←→↑↓', m.help.move],
  ['Alt+↑↓', m.help.reorder],
  ['Esc', m.help.back],
  [m.keys.digits, m.help.openLevelsHere],
  ['0', m.actions['expand-all'].label],
  // Clipboard events, not keys: see interactions/clipboard.ts.
  ['Ctrl+C', m.actions.copy.label],
  ['Ctrl+X', m.actions.cut.label],
  ['Ctrl+V', m.help.pasteChild],
  [m.keys.ctrlClick, m.help.addToSelection],
];

/** An action's words: `label` everywhere, `short` on the narrow hint line. */
export function actionText(m: Messages, action: ToolbarAction): { label: string; short: string } {
  if (action !== 'expand-all' && isExpand(action)) {
    const label = m.expandTo(expandLevel(action));
    return { label, short: label };
  }
  const text: { label: string; short?: string } = m.actions[action];
  return { label: text.label, short: text.short ?? text.label };
}

export const actionLabel = (m: Messages, action: ToolbarAction): string =>
  actionText(m, action).label;

interface KeyState {
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}

const same = (a: string, b: string) => (a.length === 1 ? a.toLowerCase() === b : a === b);

export function shortcutFor(event: KeyState): ToolbarAction | undefined {
  if (event.altKey) return undefined;
  const mod = event.ctrlKey || event.metaKey;
  return SHORTCUTS.find(({ keys }) =>
    keys.some(
      (combo) =>
        same(event.key, combo.key) &&
        (combo.shift === 'any' || (combo.shift ?? false) === event.shiftKey) &&
        (combo.mod ?? false) === mod,
    ),
  )?.action;
}

const keyName = ({ key, shift, mod }: KeyCombo) =>
  [
    mod && 'Ctrl',
    shift === true && 'Shift',
    key === ' ' ? 'Space' : key.length === 1 ? key.toUpperCase() : key,
  ]
    .filter(Boolean)
    .join('+');

export type FileAction = 'new' | 'open' | 'save' | 'save-as';

export interface FileShortcut {
  action: FileAction;
  key: KeyCombo;
}

/**
 * File keys. Apart from `SHORTCUTS`: they work while typing into a
 * node too, and only in a host that owns its files (`EditorPlatform.fileKeys`). In Obsidian the
 * same keys stay Obsidian's.
 */
export const FILE_SHORTCUTS: readonly FileShortcut[] = [
  { action: 'new', key: { key: 'n', mod: true } },
  { action: 'open', key: { key: 'o', mod: true } },
  { action: 'save', key: { key: 's', mod: true } },
  { action: 'save-as', key: { key: 's', mod: true, shift: true } },
];

export function fileShortcutFor(event: KeyState): FileAction | undefined {
  if (event.altKey || !(event.ctrlKey || event.metaKey)) return undefined;
  return FILE_SHORTCUTS.find(
    ({ key }) => same(event.key, key.key) && (key.shift ?? false) === event.shiftKey,
  )?.action;
}

/** Ctrl+, opens the settings, in a host that gives the key to the editor (`HostSettings.key`). */
export const SETTINGS_KEY_HINT = 'Ctrl+,';

export function isSettingsShortcut(event: KeyState): boolean {
  return event.key === ',' && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
}

/** `Ctrl+S` and the like, for ≡ and the key list. */
export function fileKeyHint(action: FileAction): string {
  const shortcut = FILE_SHORTCUTS.find((item) => item.action === action);
  return shortcut ? keyName(shortcut.key) : '';
}

/** The first key of an action, e.g. `Shift+Z`, or an empty string. */
export function keyHint(action: ToolbarAction): string {
  const shortcut = SHORTCUTS.find((item) => item.action === action);
  const combo = shortcut?.keys[0];
  return combo ? keyName(combo) : (shortcut?.hint ?? '');
}

/** `label (key)` for buttons. */
export function labelWithKey(m: Messages, action: ToolbarAction): string {
  const label = actionLabel(m, action);
  const hint = keyHint(action);
  return hint ? `${label} (${hint})` : label;
}

/**
 * The actions that only change what is shown, not the text: all a map to look at offers (the
 * viewer). Folds count as shown here: the viewer does not keep them.
 */
export const VIEW_ACTIONS: ReadonlySet<ToolbarAction> = new Set<ToolbarAction>([
  'fold',
  'focus',
  ...EXPAND_LEVELS.map((level) => `expand-${level}` as const),
  'expand-all',
  'root',
  'fit-branch',
  'fit',
  'help',
]);

/** `shortcutFor` limited to `VIEW_ACTIONS`. */
export function viewShortcutFor(event: KeyState): ToolbarAction | undefined {
  const action = shortcutFor(event);
  return action && VIEW_ACTIONS.has(action) ? action : undefined;
}

/** The shortcuts with keys as `key 説明` pairs, in table order, without the hidden ones. */
export function shortcutPairs(
  m: Messages,
  include: (action: ToolbarAction) => boolean = () => true,
): [string, string][] {
  return SHORTCUTS.filter((item) => item.keys.length && !item.hidden && include(item.action)).map(
    (item): [string, string] => [item.keys.map(keyName).join(' / '), actionLabel(m, item.action)],
  );
}

/** Every shortcut as `key 説明` pairs, for the help line. */
export function shortcutHelp(m: Messages): [string, string][] {
  return [...moveHints(m), ...shortcutPairs(m)];
}
