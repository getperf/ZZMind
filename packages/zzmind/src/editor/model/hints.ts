import type { Messages } from '../../i18n/messages';
import {
  actionText,
  FILE_SHORTCUTS,
  fileKeyHint,
  keyHint,
  SETTINGS_KEY_HINT,
  shortcutHelp,
  shortcutPairs,
  VIEW_ACTIONS,
  type FileAction,
  type ToolbarAction,
} from './shortcuts';

/** What the one-line hint is about: the map, a held modifier, or typing into a node. */
export type HintMode = 'map' | 'shift' | 'alt' | 'ctrl' | 'editing' | 'search';

export interface Hint {
  keys: string;
  label: string;
  /** A related key shown in the same item, e.g. `Space 畳む / Shift+Space ここだけ`. */
  also?: Hint;
}

/** An action's key with its words: the narrow `short` on the line, else the full label. */
const hintOf = (m: Messages, action: ToolbarAction, short = true): Hint => {
  const text = actionText(m, action);
  return { keys: keyHint(action), label: short ? text.short : text.label };
};

/**
 * The map's hints, most needed first: the line drops whole items from the end when it is
 * narrow. Keys nobody would guess (Z, Esc, Space, digits) come before Tab and Enter, which
 * most outliners share, and arrows last.
 */
const mapHints = (m: Messages): Hint[] => [
  hintOf(m, 'fit-branch'),
  hintOf(m, 'fit'),
  { keys: 'Esc', label: m.help.back },
  { ...hintOf(m, 'fold'), also: hintOf(m, 'focus') },
  { keys: m.keys.digits, label: m.help.openLevels },
  hintOf(m, 'edit'),
  hintOf(m, 'child'),
  hintOf(m, 'sibling'),
  { keys: 'Alt+↑↓', label: m.help.reorder },
  hintOf(m, 'delete'),
  hintOf(m, 'root'),
];

/** While the modifier is held: what it does with the wheel first, then with keys. */
const shiftHints = (m: Messages): Hint[] => [
  hintOf(m, 'fit', false),
  hintOf(m, 'sibling-before'),
  hintOf(m, 'focus', false),
  hintOf(m, 'redo'),
];
const altHints = (m: Messages): Hint[] => [{ keys: 'Alt+↑↓', label: m.help.reorderSiblings }];
const ctrlHints = (m: Messages): Hint[] => [
  hintOf(m, 'undo'),
  hintOf(m, 'redo'),
  { keys: 'Ctrl+C', label: m.actions.copy.label },
  { keys: 'Ctrl+V', label: m.help.pasteChild },
  { keys: 'Ctrl+Enter', label: m.actions.edit.label },
  hintOf(m, 'search'),
  { keys: m.keys.ctrlWheel, label: m.help.zoom },
];
const editingHints = (m: Messages): Hint[] => [
  { keys: 'Enter', label: m.help.commit },
  { keys: 'Esc', label: m.help.cancel },
  { keys: 'Shift+Enter', label: m.help.newline },
  { keys: 'Tab', label: m.help.commitAddChild },
  { keys: 'Shift+Tab', label: m.help.commitAddAbove },
];

/** While the search box has focus. */
const searchHints = (m: Messages): Hint[] => [
  { keys: 'Enter', label: m.search.next },
  { keys: 'Shift+Enter', label: m.search.previous },
  { keys: 'Esc', label: m.search.back },
  { keys: m.search.keepKeys, label: m.search.keep },
];

const wrapWheel = (m: Messages): Hint => ({ keys: m.keys.shiftWheel, label: m.help.wrapWheel });
const aspectWheel = (m: Messages): Hint => ({ keys: m.keys.altWheel, label: m.help.aspectWheel });

export function keyHints(m: Messages, mode: HintMode): Hint[] {
  if (mode === 'editing') return editingHints(m);
  if (mode === 'search') return searchHints(m);
  if (mode === 'shift') return [wrapWheel(m), ...shiftHints(m)];
  if (mode === 'alt') return [aspectWheel(m), ...altHints(m)];
  if (mode === 'ctrl') return ctrlHints(m);
  return mapHints(m);
}

/**
 * The end of the line, kept while the hints before it drop: the wheels used often and where the
 * rest is. The aspect (Alt+wheel) is rarer: it shows while Alt is held and in the `?` list.
 */
export function wheelHints(m: Messages): Hint[] {
  return [
    { keys: m.keys.wheel, label: m.help.zoomShort },
    { keys: '+Shift', label: m.help.wrapShort },
    { keys: keyHint('help'), label: m.help.allKeys },
  ];
}

export interface HelpGroup {
  title: string;
  hints: Hint[];
}

export interface HelpKeys {
  /** The host's file keys (`EditorPlatform.fileKeys`). */
  files?: readonly FileAction[];
  /** ≡ is on screen, so Alt and F10 open it. */
  menu?: boolean;
  /** Ctrl+, opens the settings (`HostSettings.key`). */
  settings?: boolean;
}

/** The `?` overlay: every key, grouped by when it applies. */
export function helpGroups(
  m: Messages,
  { files = [], menu = false, settings = false }: HelpKeys = {},
): HelpGroup[] {
  const fileHints: Hint[] = [
    ...FILE_SHORTCUTS.filter((item) => files.includes(item.action)).map((item): Hint => ({
      keys: fileKeyHint(item.action),
      label: m.files[item.action],
    })),
    ...(settings ? [{ keys: SETTINGS_KEY_HINT, label: m.help.settings }] : []),
    ...(menu
      ? [
          { keys: 'Alt / F10', label: m.help.menu },
          { keys: m.keys.accessKey, label: m.help.accessKeys },
        ]
      : []),
  ];
  return [
    {
      title: m.help.groups.mouse,
      hints: [
        { keys: m.keys.wheel, label: m.help.zoomAll },
        wrapWheel(m),
        aspectWheel(m),
        { keys: m.keys.dragBackground, label: m.help.pan },
        { keys: m.keys.dragNode, label: m.help.dragNode },
        { keys: m.keys.doubleClick, label: m.actions.edit.label },
        { keys: m.keys.rightClick, label: m.help.menuShort },
      ],
    },
    {
      title: m.help.groups.map,
      hints: shortcutHelp(m).map(([keys, label]) => ({ keys, label })),
    },
    { title: m.help.groups.editing, hints: editingHints(m) },
    ...(fileHints.length ? [{ title: m.help.groups.files, hints: fileHints }] : []),
  ];
}

/**
 * The `?` overlay of a map to look at: the view keys of the editor and
 * the wheels as the viewer takes them. Nothing here changes the note.
 */
export function viewerHelpGroups(
  m: Messages,
  { expand = false }: { expand?: boolean } = {},
): HelpGroup[] {
  return [
    {
      title: m.help.groups.mouse,
      hints: [
        { keys: m.keys.click, label: m.help.viewer.click },
        { keys: m.keys.wheel, label: m.help.viewer.zoom },
        wrapWheel(m),
        aspectWheel(m),
        { keys: m.keys.dragBackground, label: m.help.pan },
        { keys: m.keys.doubleClick, label: m.actions.fit.label },
      ],
    },
    {
      title: m.help.groups.map,
      hints: [
        { keys: '←→↑↓', label: m.help.move },
        { keys: 'Esc', label: m.help.viewer.back },
        ...(expand ? [{ keys: 'Enter', label: m.help.viewer.expand }] : []),
        { keys: m.keys.digits, label: m.help.openLevelsHere },
        { keys: '0', label: m.actions['expand-all'].label },
        ...shortcutPairs(m, (action) => VIEW_ACTIONS.has(action)).map(([keys, label]) => ({
          keys,
          label,
        })),
      ],
    },
    {
      title: m.help.groups.notKept,
      hints: [{ keys: m.keys.viewChanges, label: m.help.viewer.viewChanges }],
    },
  ];
}
