import * as obsidian from 'obsidian';
import { messagesFor, resolveLocale, type Locale, type Messages } from 'zzmind';

/**
 * Obsidian's language, for the editor's language 自動. The map follows it and
 * has no language row of its own; Obsidian reloads when its language changes, so it is read
 * when needed. `getLanguage` is newer than this plugin's minAppVersion: before it, Obsidian
 * keeps a chosen language in localStorage and has none there for English.
 */
export function obsidianLanguages(): readonly string[] {
  const getLanguage = (obsidian as unknown as { getLanguage?: () => string }).getLanguage;
  const language =
    typeof getLanguage === 'function' ? getLanguage() : window.localStorage.getItem('language');
  return [language || 'en'];
}

/** The plugin's own words, besides the editor's: the same shape in each language. */
const ja = {
  newMapName: '無題のマップ',
  newMap: '新しいマインドマップ',
  openAsMap: 'マインドマップで開く',
  openAsMarkdown: 'Markdown で開く',
  settingsFailed: '設定画面を開けませんでした。Obsidian の設定から開いてください',
  viewName: 'マインドマップ',
  openFailed: 'マインドマップとして開けませんでした。',
  close: '閉じる',
  pin: 'ピン留め',
  unpin: 'ピン留めを外す',
  blockFailed: (reason: string) => `マップとして表示できません：${reason}`,
  nameTitle: '新しいマップの名前',
  nameFolder: (folder: string) => `場所: ${folder}`,
  create: '作成',
  cancel: 'キャンセル',
  nameProblems: {
    empty: '名前を入れてください',
    chars: '\\ / : * ? " < > | # ^ [ ] は名前に使えません',
    exists: '同じ名前のファイルがあります',
  },
  featuresHeading: '機能',
  editing: {
    name: 'ノートで作成・編集',
    description:
      'ノートとして ZZMind のマップを作成・編集します。リボン・コマンド・ファイルメニューに項目を追加します',
  },
  blocks: {
    name: 'コードブロックで表示',
    description: 'デスクトップ版でコピーした zzmind ブロックを表示します（表示のみ）',
  },
  newMapHeading: '新しいマップ',
  location: {
    name: '新しいマップの場所',
    description: 'リボン・コマンド・マップの ≡ の「新規」で作るマップを置くフォルダーです',
    choices: {
      current: '今のファイルと同じフォルダー',
      obsidian: 'Obsidian の設定に従う',
      folder: '指定したフォルダー',
    },
  },
  folder: {
    name: 'フォルダー',
    description: '「指定したフォルダー」のときの場所です。ないときは作ります。空ならルートです',
    placeholder: '例: maps',
  },
};

type PluginWords = typeof ja;

const en: PluginWords = {
  newMapName: 'Untitled map',
  newMap: 'New mind map',
  openAsMap: 'Open as mind map',
  openAsMarkdown: 'Open as Markdown',
  settingsFailed: "Could not open the settings. Open them from Obsidian's settings",
  viewName: 'Mind map',
  openFailed: 'Could not open this note as a mind map.',
  close: 'Close',
  pin: 'Pin',
  unpin: 'Unpin',
  blockFailed: (reason: string) => `Cannot show as a map: ${reason}`,
  nameTitle: 'Name of the new map',
  nameFolder: (folder: string) => `In: ${folder}`,
  create: 'Create',
  cancel: 'Cancel',
  nameProblems: {
    empty: 'Enter a name',
    chars: 'A name cannot contain \\ / : * ? " < > | # ^ [ ]',
    exists: 'A file with this name already exists',
  },
  featuresHeading: 'Features',
  editing: {
    name: 'Create and edit in notes',
    description:
      'Create and edit mind maps as notes. Adds a ribbon icon, commands and file menu items.',
  },
  blocks: {
    name: 'Show code blocks',
    description: 'Shows zzmind blocks copied from the desktop app (view only).',
  },
  newMapHeading: 'New maps',
  location: {
    name: 'Location for new maps',
    description: 'The folder for maps made from the ribbon, the command or New in a map',
    choices: {
      current: 'Same folder as the current file',
      obsidian: "Obsidian's setting for new notes",
      folder: 'In the folder below',
    },
  },
  folder: {
    name: 'Folder',
    description: 'Used with "In the folder below". Made if missing; empty is the vault root',
    placeholder: 'e.g. maps',
  },
};

const PLUGIN: { [L in Locale]: PluginWords } = { ja, en };

/** The words in Obsidian's language: the plugin's own and the editor's. */
export function words(): { plugin: PluginWords; editor: Messages } {
  const locale = resolveLocale('auto', obsidianLanguages());
  return { plugin: PLUGIN[locale], editor: messagesFor(locale) };
}
