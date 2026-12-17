import type { Messages } from './messages';

const pad = (n: number) => String(n).padStart(2, '0');
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** The English words: the same shape as `ja.ts`, which is the original. */
export const en: Messages = {
  document: {
    untitled: 'Untitled.md',
    center: 'Central topic',
    newNode: 'New node',
  },

  actions: {
    child: { label: 'Add child', short: 'Child' },
    sibling: { label: 'Add sibling', short: 'Sibling' },
    'sibling-before': { label: 'Add sibling above', short: 'Sibling above' },
    edit: { label: 'Edit' },
    delete: { label: 'Delete' },
    duplicate: { label: 'Duplicate branch' },
    cut: { label: 'Cut' },
    copy: { label: 'Copy branch' },
    'copy-markdown': { label: 'Copy as Markdown' },
    'copy-block': { label: 'Copy as Obsidian code block' },
    undo: { label: 'Undo' },
    redo: { label: 'Redo' },
    fold: { label: 'Fold', short: 'Fold' },
    highlight: { label: 'Emphasize' },
    focus: { label: 'Open only this', short: 'Only this' },
    'expand-all': { label: 'Open all below' },
    root: { label: 'Go to center' },
    'fit-branch': { label: 'Fit branch (again: wider)', short: 'Fit branch' },
    fit: { label: 'Show all', short: 'All' },
    help: { label: 'Keys' },
    search: { label: 'Find in map', short: 'Find' },
  },
  expandTo: (levels: number) => `Open ${plural(levels, 'level', 'levels')}`,

  files: {
    new: 'New',
    open: 'Open',
    save: 'Save',
    'save-as': 'Save as',
  },

  keys: {
    wheel: 'Wheel',
    ctrlWheel: 'Ctrl+Wheel',
    shiftWheel: 'Shift+Wheel',
    altWheel: 'Alt+Wheel',
    ctrlClick: 'Ctrl+Click',
    click: 'Click',
    doubleClick: 'Double-click',
    rightClick: 'Right-click',
    dragBackground: 'Drag background',
    dragNode: 'Drag node',
    digits: '1–9',
    upTo: '–',
    accessKey: 'Letter',
    viewChanges: 'Folds, wrap, spacing',
  },

  help: {
    move: 'Move in screen direction',
    reorder: 'Reorder',
    reorderSiblings: 'Reorder among siblings',
    back: 'Back to previous view',
    openLevels: 'Open N levels',
    openLevelsHere: 'Open N levels below',
    pasteChild: 'Paste as child',
    addToSelection: 'Add or remove a node from the selection',
    zoom: 'Zoom',
    zoomShort: 'Zoom',
    wrapShort: 'Wrap',
    allKeys: 'All keys',
    wrapWheel: 'Wrap width (away: wider, toward you: narrower)',
    aspectWheel: 'Branch spacing (away: taller, toward you: wider)',
    commit: 'Confirm',
    cancel: 'Cancel',
    newline: 'New line',
    commitAddChild: 'Confirm and add child',
    commitAddAbove: 'Confirm and add above',
    settings: 'Settings',
    menu: 'Open or close the menu',
    accessKeys: 'In the menu, run the item with that letter in brackets (1–9: recent files)',
    zoomAll: 'Zoom (also Ctrl+Wheel and pinch)',
    pan: 'Move the view',
    dragNode: 'Change parent or order',
    menuShort: 'Menu',
    groups: {
      mouse: 'Mouse',
      map: 'Map',
      editing: 'While typing',
      files: 'Files and menu',
      notKept: 'Not kept in the note',
    },
    viewer: {
      click: 'Select a node; keys and the wheel then go to the map',
      zoom: 'Zoom (after a click; Ctrl+Wheel and pinch any time)',
      back: 'Back to previous view, or leave the map when there is nothing to go back to',
      expand: 'Show larger (also the button at the top right)',
      viewChanges: 'Changes for viewing only; reopening the note undoes them',
    },
    close: 'Press any key or click to close',
  },

  menu: {
    button: 'Menu',
    unsaved: 'Unsaved changes',
    openText: 'Import text…',
    recent: 'Recent files',
    actual: 'Actual size',
    resetLook: 'Reset spacing and wrap',
    settings: 'Settings…',
    recentIn: (name: string, folder: string) => `${name} (${folder})`,
    openLevels: 'Open levels',
  },

  screen: {
    map: 'Mind map',
    canvas: 'Map drawing',
    nodeText: 'Node text',
    expand: 'Expand',
    fold: 'Fold',
    close: 'Close',
    closeEsc: 'Close (Esc)',
    selected: (count: number) => `${plural(count, 'node', 'nodes')} selected`,
    nodes: 'nodes',
    viewer: 'Mind map (view only)',
    viewerTip: 'Click to use keys and the wheel (? for the key list)',
    enlarge: 'Show larger (Enter)',
  },

  search: {
    box: 'Find in map',
    placeholder: 'Find',
    count: (at: number, total: number) => `${at}/${total}`,
    none: 'No results',
    next: 'Next',
    previous: 'Previous',
    back: 'Back to before the search',
    keep: 'Stay here',
    keepKeys: 'Tab / click',
  },

  hud: {
    wide: 'Wide',
    tall: 'Tall',
    wrap: (em: number) => `Wrap ${em}`,
  },

  status: {
    copied: 'Copied',
    copiedMarkdown: 'Copied as Markdown',
    copiedBlock: 'Copied as an Obsidian code block',
    copyFailed: 'Could not copy',
    cutFailed: 'Could not cut',
    inHighlight: (text: string) => `Inside the emphasized branch “${text}”`,
    importedText: 'Imported tab-indented text',
    lookReset: 'Spacing and wrap reset to defaults',
    newMap: 'Created a new map',
    newMapDraft: 'Created a new map. It is kept as a draft until you save it',
    created: (name: string) => `Created ${name}`,
    createFailed: 'Could not create the map',
    loadFailed: 'Could not open the file',
    recentGone: (name: string) => `${name} was not found and was removed from the list`,
    alreadyOpen: (name: string) => `${name} is already open in this window`,
    windowFailed: 'Could not open a new window',
    dropOne: (count: number) =>
      `Only one file can be opened at a time (${count} were dropped). Drop them one by one`,
    dropGone: (name: string) => `${name} was not found`,
    dropUnsupported: (name: string) => `${name} cannot be opened. Drop a .md or .txt file`,
    saved: (name: string) => `Saved to ${name}`,
    saveFailed: 'Could not save',
    changedOutside: (name: string, auto: boolean) =>
      `${name} was changed outside. ${auto ? 'Autosave has stopped. ' : ''}Save again to overwrite it. To keep the outside changes, save as another name or open it again`,
    confirmDiscard: 'You have unsaved changes. Discard them and continue?',
    discardAndContinue: 'Discard and continue',
    keptUnsaved: 'The changes could not be saved, so this map stays open',
  },

  notes: {
    importedText: 'Imported tab-indented text. Saving creates a Markdown file',
    newerVersion:
      'This file is from a newer version. It is not overwritten; save it under another name',
    importedList: 'Imported a bullet list. Saving adds the mindmap front matter',
    opened: (name: string) => `Opened ${name}`,
    openedDownload: (name: string) =>
      `Opened ${name}. This browser cannot overwrite it, so saving downloads a file`,
    draftRestored: (name: string) =>
      `Opened unsaved ${name}. It is kept as a draft until you save it`,
  },

  format: {
    'front-matter-end': 'The front matter has no closing ---',
    'tab-indent': 'Indent levels with tabs',
    'level-skip': 'An indent level is skipped',
    'one-root': 'Use a single top-level item',
    'no-parent': 'The node has no parent',
    'not-list': 'Write the text as a bullet list',
    'no-list': 'There is no bullet list',
    empty: 'The text is empty',
    atLine: (line: number, text: string) => `Line ${line}: ${text}`,
  },

  errors: {
    writeDenied: 'Writing to the file was not allowed',
    startFailed: 'Could not start',
  },

  host: {
    title: (name: string, dirty: boolean, linked: boolean, app: string) =>
      `${dirty ? '● ' : ''}${name}${linked ? '' : ' (draft)'} - ${app}`,
    draft: ' (draft)',
    draftLabel: (name: string, at: Date) =>
      `${name} (${at.getMonth() + 1}/${at.getDate()} ${pad(at.getHours())}:${pad(at.getMinutes())})`,
    restore: (label: string, more: number) =>
      `A map was not saved.\n${label}` +
      (more > 0 ? `\n${plural(more, 'more map', 'more maps')} (asked at the next start).` : '') +
      '\nOpen it?',
    restoreButtons: { open: 'Open', discard: 'Discard', later: 'Later' },
    discardDraft: (label: string) =>
      `Discard ${label}?\nCancel to be asked again the next time you open the app.`,
    unsaved: (reason: string) =>
      (reason === 'changed'
        ? 'The file was changed outside, so it was not overwritten.'
        : reason === 'failed'
          ? 'Saving failed.'
          : 'This map has no file to save to (draft).') + '\nYou have unsaved changes.',
    unsavedButtons: { saveAs: 'Save as', discard: 'Close without saving', cancel: 'Cancel' },
    filters: {
      maps: 'Mind map',
      markdown: 'Mind map (Markdown)',
      tabText: 'Tab-indented text',
    },
  },

  settings: {
    title: 'Settings',
    heading: 'Appearance',
    close: 'Close',
    theme: {
      name: 'Theme',
      description: (follows: string) => `Light or dark. Auto follows ${follows}`,
      choices: { auto: 'Auto', light: 'Light', dark: 'Dark' },
    },
    emphasisHue: {
      name: 'Emphasis color',
      description: () => 'The color of branches emphasized with Ctrl+B',
      choices: { yellow: 'Yellow', orange: 'Orange', red: 'Red', blue: 'Blue', green: 'Green' },
    },
    fontFamily: {
      name: 'Font',
      description: () => 'The font for map text. Auto follows the display language',
      choices: {
        auto: 'Auto',
        segoe: 'Segoe UI',
        meiryo: 'Meiryo',
        yugothic: 'Yu Gothic UI',
        bizud: 'BIZ UDPGothic',
      },
    },
    language: {
      name: 'Language',
      description: (follows: string) => `The language of the screen. Auto follows ${follows}`,
      choices: { auto: 'Auto', ja: '日本語', en: 'English' },
    },
  },
};
