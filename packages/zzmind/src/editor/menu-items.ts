import type { RecentFile } from '../platform/contracts';
import type { MainMenuItem } from './components/MainMenu';
import type { Messages } from '../i18n/messages';
import { actionLabel, keyHint, SETTINGS_KEY_HINT, type FileAction } from './model/shortcuts';

/** What ≡ offers and runs: the host's file commands, then reading, view, settings and help. */
export interface MenuContext {
  /** The host saves files; `openable` and `saveAsShown` narrow its commands. */
  files: boolean;
  openable: boolean;
  saveAsShown: boolean;
  /** The key a file command has on this host, shown beside it. */
  fileHint: (action: FileAction) => { hint?: string };
  recent: RecentFile[];
  /** The host has a settings screen; `settingsKey`: Ctrl+, opens it. */
  settings: boolean;
  settingsKey: boolean;
  run: {
    newFile: () => void;
    openFile: () => void;
    save: (saveAs: boolean) => void;
    openText: () => void;
    openRecent: (file: RecentFile) => void;
    fit: () => void;
    fitBranch: () => void;
    actual: () => void;
    resetLook: () => void;
    openSettings: () => void;
    help: () => void;
  };
}

/** The items of ≡, in order; '-' is a separator. */
export function menuItems(m: Messages, menu: MenuContext): MainMenuItem[] {
  const { run } = menu;
  return [
    ...(menu.files
      ? [
          { label: m.files.new, access: 'n', ...menu.fileHint('new'), run: run.newFile },
          ...(menu.openable
            ? [
                {
                  label: `${m.files.open}…`,
                  access: 'o',
                  ...menu.fileHint('open'),
                  run: run.openFile,
                },
              ]
            : []),
          {
            label: m.files.save,
            access: 's',
            ...menu.fileHint('save'),
            run: () => run.save(false),
          },
          ...(menu.saveAsShown
            ? [
                {
                  label: `${m.files['save-as']}…`,
                  access: 'a',
                  ...menu.fileHint('save-as'),
                  run: () => run.save(true),
                },
              ]
            : []),
        ]
      : []),
    { label: m.menu.openText, access: 't', run: run.openText },
    // Submenus: 1〜9 still open a recent file straight from ≡.
    ...(menu.recent.length
      ? [
          {
            label: m.menu.recent,
            access: 'r',
            submenu: recentLabels(m, menu.recent).map(({ file, label }, index) => ({
              label,
              ...(index < 9 ? { access: String(index + 1) } : {}),
              ...(file.folder ? { title: file.folder } : {}),
              run: () => run.openRecent(file),
            })),
          },
        ]
      : []),
    '-',
    { label: actionLabel(m, 'fit'), hint: keyHint('fit'), run: run.fit },
    { label: actionLabel(m, 'fit-branch'), hint: keyHint('fit-branch'), run: run.fitBranch },
    { label: m.menu.actual, run: run.actual },
    { label: m.menu.resetLook, run: run.resetLook },
    '-',
    ...(menu.settings
      ? [
          {
            label: m.menu.settings,
            access: 'p',
            ...(menu.settingsKey ? { hint: SETTINGS_KEY_HINT } : {}),
            run: run.openSettings,
          },
        ]
      : []),
    { label: actionLabel(m, 'help'), access: 'k', hint: keyHint('help'), run: run.help },
  ];
}

/** Names for the ≡ list; a name shared by files in two folders shows its folder too. */
function recentLabels(m: Messages, files: RecentFile[]): { file: RecentFile; label: string }[] {
  const counts = new Map<string, number>();
  for (const file of files) counts.set(file.name, (counts.get(file.name) ?? 0) + 1);
  return files.map((file) => ({
    file,
    label: (counts.get(file.name) ?? 0) > 1 ? m.menu.recentIn(file.name, file.folder) : file.name,
  }));
}
