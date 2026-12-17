import type { MindMapDocument, MindMapNode } from '../core/document';
import {
  DEFAULT_STYLE,
  parsePersistent,
  serializePersistent,
  type FileStyle,
  type MapSettings,
} from '../core/persistent-format';
import { parseIndented } from '../core/text-format';
import { DEFAULT_SPACING, type SpacingControl } from '../layout/spacing';
import { DEFAULT_MESSAGES, type Messages } from '../i18n/messages';
import type { FileLink, OpenedDocument } from '../platform/contracts';

/** The file behind the map. Not part of the document or its history. */
export interface FileSession {
  /** Shown in the header and offered when saving. */
  name: string;
  /** Where Ctrl+S writes; null saves as (a new map, an import, a read-only file). */
  link: FileLink | null;
  style: FileStyle;
  /** The view settings as last read or saved, to tell whether they changed since. */
  settings: MapSettings;
  /** From a newer version: shown, but never written back over. */
  readOnly: boolean;
  /** Counts loads, so the view settings are applied once per file. */
  revision: number;
  /** The draft that keeps this map while it has no file; null until its first change. */
  draft: string | null;
}

/** The text a new map, node or file starts with, in the language it is made in. */
export type DocumentTexts = Messages['document'];

/**
 * What a host starts with when it is given no file: an empty map, kept as a draft once changed.
 * Its words stay in the document whatever the language later is.
 */
export const blankDocument = (
  texts: DocumentTexts = DEFAULT_MESSAGES.document,
): MindMapDocument => ({
  root: { id: '1', text: texts.center, children: [] },
  sourceName: texts.untitled,
});

export function untitledSession(name: string, revision = 0): FileSession {
  return {
    name,
    link: null,
    style: DEFAULT_STYLE,
    settings: {},
    readOnly: false,
    revision,
    draft: null,
  };
}

/** A `.md` name for saving an import such as `kpt.txt`. */
export const markdownName = (name: string) =>
  name.replace(/\.(txt|markdown)$/i, '') + (/\.md$/i.test(name) ? '' : '.md');

/** Why a file opened as it did, for the status line (`noteText`). */
export interface LoadNote {
  kind:
    | 'imported-text'
    | 'newer-version'
    | 'imported-list'
    | 'opened'
    | 'opened-download'
    | 'draft-restored';
  name: string;
}

export interface LoadedMap {
  root: MindMapNode;
  file: Omit<FileSession, 'revision'>;
  /** Why the file is not linked for Ctrl+S, for the status line. */
  note: LoadNote;
}

export function noteText(m: Messages, { kind, name }: LoadNote): string {
  if (kind === 'imported-text') return m.notes.importedText;
  if (kind === 'newer-version') return m.notes.newerVersion;
  if (kind === 'imported-list') return m.notes.importedList;
  if (kind === 'opened') return m.notes.opened(name);
  if (kind === 'opened-download') return m.notes.openedDownload(name);
  return m.notes.draftRestored(name);
}

/**
 * Reads a picked file. Tab text (`.txt`) and Markdown lists without `mindmap` are imports: they
 * are not written back in place, since saving turns them into the persistent format.
 */
export function loadMapFile(source: OpenedDocument): LoadedMap {
  if (/\.txt$/i.test(source.name)) {
    return {
      root: parseIndented(source.text),
      file: { ...untitledSession(markdownName(source.name)) },
      note: { kind: 'imported-text', name: source.name },
    };
  }
  const map = parsePersistent(source.text);
  const writable = map.persistent && !map.readOnly;
  return {
    root: map.root,
    file: {
      name: writable ? source.name : markdownName(source.name),
      link: writable ? source.link : null,
      style: map.style,
      settings: map.settings,
      readOnly: map.readOnly,
      draft: null,
    },
    note: {
      kind: map.readOnly
        ? 'newer-version'
        : !map.persistent
          ? 'imported-list'
          : source.link
            ? 'opened'
            : 'opened-download',
      name: source.name,
    },
  };
}

/** The toolbar's state as file settings: values at their defaults are left out. */
export function settingsOf(
  spacing: SpacingControl,
  wrapEm: number | null,
  defaultWrapEm: number,
): MapSettings {
  const settings: MapSettings = {};
  if (spacing.hspace !== DEFAULT_SPACING.hspace) settings.hspace = spacing.hspace;
  if (spacing.vspace !== DEFAULT_SPACING.vspace) settings.vspace = spacing.vspace;
  if (wrapEm !== null && wrapEm !== defaultWrapEm) settings.wrapEm = wrapEm;
  return settings;
}

export const sameSettings = (a: MapSettings, b: MapSettings): boolean =>
  a.hspace === b.hspace && a.vspace === b.vspace && a.wrapEm === b.wrapEm;

/** The toolbar's state for file settings: what `settingsOf` reads back. */
export function controlsOf(settings: MapSettings): {
  spacing: SpacingControl;
  wrapEm: number | null;
} {
  return {
    spacing: {
      hspace: settings.hspace ?? DEFAULT_SPACING.hspace,
      vspace: settings.vspace ?? DEFAULT_SPACING.vspace,
      overrides: {},
    },
    wrapEm: settings.wrapEm ?? null,
  };
}

export const fileText = (root: MindMapNode, settings: MapSettings, file: FileSession): string =>
  serializePersistent(root, settings, file.style);
