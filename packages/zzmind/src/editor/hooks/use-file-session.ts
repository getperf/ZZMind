import { useEffect, useRef, useState, type RefObject } from 'react';
import type { MapSettings } from '../../core/persistent-format';
import { errorText } from '../../i18n/error-text';
import { useMessages } from '../../i18n/react';
import {
  FileChangedError,
  type EditorPlatform,
  type FileDrop,
  type FileLink,
  type HostWindows,
  type OpenedDocument,
  type RecentFile,
} from '../../platform/contracts';
import { DRAFT_HEARTBEAT, newDraftId } from '../drafts';
import { fileText, loadMapFile, noteText, sameSettings } from '../file-session';
import { fileKeyHint, fileShortcutFor, type FileAction } from '../model/shortcuts';
import type { HostLink, HostSaveOptions, SaveOutcome } from '../mount';
import type { EditorState, EditorStore } from '../state';

/** The files a drop opens as a map: those 開く offers. */
const MAP_FILE = /\.(md|txt)$/i;

interface Options {
  store: EditorStore;
  state: EditorState;
  platform: EditorPlatform;
  /** The host's link for autosave and saving on close. */
  host: HostLink | undefined;
  /** The look a save writes (`useLook`). */
  fileSettings: MapSettings;
  mounted: RefObject<boolean>;
  setStatus: (message: string) => void;
  /** Puts what is being typed into the map, before a save or another map. */
  commitTyping: () => void;
  focusMap: () => void;
}

/**
 * The map's file: 新規・開く・保存 and their keys, the host's autosave and close
 * through `host.session`, the draft of a map without a file, and the recent files with the start
 * list over a blank map. One write runs at a time; a file changed outside is not written over
 * without a second save.
 */
export function useFileSession({
  store,
  state,
  platform,
  host,
  fileSettings,
  mounted,
  setStatus,
  commitTyping,
  focusMap,
}: Options) {
  const m = useMessages();
  const dirty = state.document !== state.saved || !sameSettings(fileSettings, state.file.settings);
  const files = Boolean(platform.saveDocument);
  const openable = Boolean(platform.openDocument);
  const saveAsShown = !platform.boundToFile;
  const linked = state.file.link !== null;
  /** The file commands this host offers, in ≡ order. */
  const fileActions: FileAction[] = files
    ? [
        'new',
        ...(openable ? ['open' as const] : []),
        'save',
        ...(saveAsShown ? ['save-as' as const] : []),
      ]
    : [];
  const fileKeyActions = platform.fileKeys ? fileActions : [];
  const fileHint = (action: FileAction) =>
    fileKeyActions.includes(action) ? { hint: fileKeyHint(action) } : {};

  const saving = useRef(false);
  const inflight = useRef<Promise<SaveOutcome> | null>(null);
  const latest = useRef<{
    dirty: boolean;
    hostSave: (options: HostSaveOptions) => Promise<SaveOutcome>;
    queuedSave: (options: HostSaveOptions) => Promise<SaveOutcome>;
    dropDraft: () => Promise<void>;
  }>({
    dirty: false,
    hostSave: async () => 'failed',
    queuedSave: async () => 'failed',
    dropDraft: async () => {},
  });
  /** The draft this editor last held, to remove it once the map no longer needs it. */
  const heldDraft = useRef<string | null>(state.file.draft);
  /** The link a save was refused for; saving to it again writes over the outside change. */
  const conflict = useRef<FileLink | null>(null);
  /** Files used lately, newest first; empty without a host that keeps them. */
  const [recent, setRecent] = useState<RecentFile[]>([]);
  /**
   * The list over the blank map of a plain start: the map it was shown over, or null once
   * it is gone. A start with a file or a draft has loaded one already (revision above 0).
   */
  const [startOver, setStartOver] = useState(() =>
    platform.recent && store.getSnapshot().file.revision === 0
      ? store.getSnapshot().document
      : null,
  );

  useEffect(() => {
    if (!dirty || !files) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, files]);

  /**
   * Before 新規 or 開く: saves what can be saved without asking (a pending autosave), and asks
   * only about changes that would be lost. A map's draft goes with it once it is replaced.
   */
  async function mayReplace(): Promise<boolean> {
    const outcome = await queuedSave({});
    if (!mounted.current) return false;
    if (outcome === 'saved' || outcome === 'clean') return true;
    // The save failed (a file changed outside, a write refused). The desktop app never gets
    // here: it opens another map in a new window.
    if (!platform.confirm) {
      setStatus(m.status.keptUnsaved);
      return false;
    }
    const accepted = await platform.confirm({
      message: m.status.confirmDiscard,
      accept: m.status.discardAndContinue,
    });
    return accepted && mounted.current;
  }

  async function newFile() {
    // What was being typed goes into the map first, as for 開く and 保存.
    commitTyping();
    const windows = platform.windows;
    if (windows && !blankNow()) {
      try {
        await windows.open(null);
      } catch (error) {
        if (mounted.current) setStatus(errorText(m, error, m.status.windowFailed));
      }
      return;
    }
    if (dirtyNow() && !(await mayReplace())) return;
    if (!platform.createDocument) {
      conflict.current = null;
      store.newMap();
      setStatus(platform.drafts ? m.status.newMapDraft : m.status.newMap);
      focusMap();
      return;
    }
    try {
      const source = await platform.createDocument();
      if (!mounted.current || !source) return;
      conflict.current = null;
      store.load(loadMapFile(source));
      setStatus(m.status.created(source.name));
      focusMap();
    } catch (error) {
      if (mounted.current) setStatus(errorText(m, error, m.status.createFailed));
    }
  }

  async function openFile() {
    const pick = platform.openDocument;
    if (pick) await openFrom(() => pick());
  }

  /** 開く from the recent list: a file that is gone is taken off it. */
  async function openRecent(file: RecentFile) {
    const recentFiles = platform.recent;
    if (!recentFiles) return;
    await openFrom(async () => {
      const source = await recentFiles.open(file.id);
      if (!source && mounted.current) {
        setRecent((list) => list.filter((item) => item.id !== file.id));
        setStatus(m.status.recentGone(file.name));
      }
      return source;
    });
  }

  async function openFrom(read: () => Promise<OpenedDocument | null>) {
    commitTyping();
    const windows = platform.windows;
    if (!windows && dirtyNow() && !(await mayReplace())) return;
    try {
      const source = await read();
      if (!mounted.current || !source) return;
      if (windows && (await sentAway(windows, source))) return;
      const loaded = loadMapFile(source);
      conflict.current = null;
      store.load(loaded);
      setStatus(noteText(m, loaded.note));
      focusMap();
    } catch (error) {
      if (mounted.current) setStatus(errorText(m, error, m.status.loadFailed));
    }
  }

  /**
   * With windows: true when `source` is already in a window, brought
   * forward, or went to a new one. Only a blank window takes it in place, so no map is replaced.
   */
  async function sentAway(windows: HostWindows, source: OpenedDocument): Promise<boolean> {
    const found = source.link ? await windows.focus(source.link) : null;
    if (found === 'here' && mounted.current) setStatus(m.status.alreadyOpen(source.name));
    if (found) return true;
    if (blankNow()) return false;
    // The link, not the text: the new window reads the file itself, and links it if it can.
    await windows.open(source.link);
    return true;
  }

  /**
   * A map the window may give up for another without a word: without a file, unchanged, and
   * only a root, as at start or after 新規.
   */
  function blankNow(): boolean {
    const { document, file } = store.getSnapshot();
    return (
      file.link === null &&
      file.draft === null &&
      !dirtyNow() &&
      document.root.children.length === 0
    );
  }

  /** Dirty as of now, for a host's save that runs after a commit this render has not seen. */
  function dirtyNow(): boolean {
    const now = store.getSnapshot();
    return now.document !== now.saved || !sameSettings(fileSettings, now.file.settings);
  }

  async function save(saveAs: boolean) {
    if (!platform.saveDocument || saving.current) return;
    // A save while typing keeps what was typed.
    commitTyping();
    const { file } = store.getSnapshot();
    const link = saveAs || file.readOnly ? null : file.link;
    await write(link, link !== null && conflict.current === link, false);
  }

  /**
   * A host's save (autosave, close): never asks unless `saveAs`, never writes over a change. A
   * map without a file is kept as a draft instead ('nolink'), and its draft goes once it is clean.
   */
  async function hostSave({ saveAs = false, commitDraft = false }: HostSaveOptions) {
    if (!platform.saveDocument) return 'failed';
    if (commitDraft) commitTyping();
    if (!saveAs && !dirtyNow()) {
      await dropDraft();
      return 'clean';
    }
    const { file } = store.getSnapshot();
    const link = saveAs || file.readOnly ? null : file.link;
    if (!saveAs && !link) {
      await keepDraft();
      return 'nolink';
    }
    if (link && conflict.current === link) return 'changed';
    return write(link, false, !saveAs);
  }

  /** Writes the map to its draft, made at the first change of a map without a file. */
  async function keepDraft() {
    const drafts = platform.drafts;
    if (!drafts) return;
    const { document, file } = store.getSnapshot();
    const id = file.draft ?? newDraftId();
    try {
      await drafts.write({
        id,
        name: file.name,
        text: fileText(document.root, fileSettings, file),
      });
    } catch {
      // Not kept: closing still asks, as it does for any map without a file.
      return;
    }
    // Another map may have been opened while it was written; that one has a draft of its own.
    if (mounted.current && store.getSnapshot().file.revision === file.revision) store.setDraft(id);
    else if (id !== file.draft) await removeDraft(id);
  }

  const removeDraft = (id: string) => platform.drafts?.remove(id).catch(() => {});

  async function dropDraft() {
    const id = store.getSnapshot().file.draft;
    if (!id) return;
    store.setDraft(null);
    await removeDraft(id);
  }

  // A draft no longer held (the map was saved, replaced or discarded) is removed.
  useEffect(() => {
    const previous = heldDraft.current;
    heldDraft.current = state.file.draft;
    if (previous && previous !== state.file.draft) void removeDraft(previous);
  }, [state.file.draft]);

  // An open draft is touched now and then, so another window does not take it as left over.
  useEffect(() => {
    const id = state.file.draft;
    const drafts = platform.drafts;
    if (!id || !drafts) return;
    const timer = window.setInterval(() => void drafts.touch(id).catch(() => {}), DRAFT_HEARTBEAT);
    return () => window.clearInterval(timer);
  }, [platform, state.file.draft]);

  /** One write at a time: waits for Ctrl+S or an autosave in progress, then saves. */
  async function queuedSave(options: HostSaveOptions): Promise<SaveOutcome> {
    while (inflight.current) await inflight.current;
    return mounted.current ? latest.current.hostSave(options) : 'failed';
  }

  function write(link: FileLink | null, overwrite: boolean, auto: boolean): Promise<SaveOutcome> {
    const { document, file } = store.getSnapshot();
    const saveDocument = platform.saveDocument;
    if (!saveDocument) return Promise.resolve('failed');
    saving.current = true;
    const run = (async (): Promise<SaveOutcome> => {
      try {
        const written = await saveDocument({
          text: fileText(document.root, fileSettings, file),
          link,
          suggestedName: file.name,
          overwrite,
          auto,
        });
        if (!mounted.current) return 'failed';
        if (!written) return 'cancelled';
        conflict.current = null;
        store.markSaved(written, fileSettings, document);
        // Gone before the host closes the window, so it is not offered again at the next start.
        if (file.draft) await removeDraft(file.draft);
        // Autosave stays quiet; the ● going away shows it.
        if (!auto) setStatus(m.status.saved(written.name));
        return 'saved';
      } catch (error) {
        if (!mounted.current) return 'failed';
        if (error instanceof FileChangedError) {
          conflict.current = link;
          setStatus(m.status.changedOutside(error.fileName, auto));
          return 'changed';
        }
        setStatus(errorText(m, error, m.status.saveFailed));
        return 'failed';
      } finally {
        saving.current = false;
        inflight.current = null;
      }
    })();
    inflight.current = run;
    return run;
  }

  const runFile = useRef<(action: FileAction) => void>(() => {});
  runFile.current = (action) => {
    if (action === 'new') void newFile();
    else if (action === 'open') void openFile();
    else void save(action === 'save-as');
  };
  // File keys work wherever focus is, typing into a node too: the window sees them first.
  const fileKeysOn = fileKeyActions.join(' ');
  useEffect(() => {
    if (!fileKeysOn) return;
    const offered = fileKeysOn.split(' ');
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      const found = fileShortcutFor(event);
      if (!found || !offered.includes(found)) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) runFile.current(found);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [fileKeysOn]);

  // The host reaches the latest render's state through `latest`; the session itself stays put.
  latest.current = { dirty, hostSave, queuedSave, dropDraft };
  useEffect(() => {
    if (!host) return;
    host.session = {
      isDirty: () => latest.current.dirty,
      save: (options) => latest.current.queuedSave(options),
      discard: () => latest.current.dropDraft(),
    };
    return () => {
      host.session = null;
    };
  }, [host]);

  // Each change of the map or its look, while unsaved, tells the host (autosave).
  const look = JSON.stringify(fileSettings);
  useEffect(() => {
    if (dirty) host?.changed();
  }, [host, dirty, state.document, state.saved, look]);

  useEffect(() => {
    let live = true;
    platform.recent
      ?.list()
      .then((list) => live && setRecent(list))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [platform]);

  // A file dropped from outside opens as 開く would; only one per drop (several: an error).
  const dropped = useRef<(drop: FileDrop) => void>(() => {});
  dropped.current = (drop) => {
    const [name] = drop.names;
    if (drop.names.length !== 1 || name === undefined) {
      setStatus(m.status.dropOne(drop.names.length));
      return;
    }
    if (!MAP_FILE.test(name)) {
      setStatus(m.status.dropUnsupported(name));
      return;
    }
    void openFrom(async () => {
      const source = await drop.open(0);
      if (!source && mounted.current) setStatus(m.status.dropGone(name));
      return source;
    });
  };
  useEffect(() => platform.drops?.listen((drop) => dropped.current(drop)), [platform]);

  // The host's windows know which file this one holds, so 開く brings it forward instead.
  useEffect(() => {
    void platform.windows?.shows(state.file.link).catch(() => {});
  }, [platform, state.file.link]);

  // A map linked to a file (opened, saved, saved as) puts that file on top of the list.
  useEffect(() => {
    const link = state.file.link;
    if (!link || !platform.recent) return;
    let live = true;
    platform.recent
      .note(link)
      .then((list) => live && list && setRecent(list))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [platform, state.file.link]);

  // The start list goes with the first change or another map.
  const startShown =
    startOver !== null &&
    startOver === state.document &&
    state.file.revision === 0 &&
    state.file.link === null &&
    recent.length > 0;
  useEffect(() => {
    if (startOver && !startShown && recent.length > 0) setStartOver(null);
  }, [startOver, startShown, recent.length]);
  useEffect(() => {
    host?.described({ name: state.file.name, dirty: files && dirty, linked });
  }, [host, state.file.name, files, dirty, linked]);

  return {
    dirty,
    files,
    openable,
    saveAsShown,
    linked,
    fileKeyActions,
    fileHint,
    newFile,
    openFile,
    openRecent,
    save,
    recent,
    startShown,
    closeStart: () => setStartOver(null),
  };
}
