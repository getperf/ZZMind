import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { coveringHighlight, findNode, type NodeId } from '../../core/document';
import type { EditCommand } from '../../core/commands';
import { layoutTree } from '../../layout/antv-layout';
import type { MeasureText } from '../../layout/types';
import { errorText } from '../../i18n/error-text';
import { useMessages } from '../../i18n/react';
import type { EditorPlatform } from '../../platform/contracts';
import { measureLayout } from '../../render/metrics';
import { mapFontStyle, type RenderProfile } from '../../render/profile';
import type { HostLink, LayoutReport } from '../mount';
import { withText, type InlineEdit, type InlineNext } from '../model/inline-edit';
import { expandLevel, isExpand, isSettingsShortcut, type ToolbarAction } from '../model/shortcuts';
import { helpGroups, keyHints, wheelHints, type HintMode } from '../model/hints';
import { searchMatches, stepMatch, withPathOpen } from '../model/search';
import {
  deleteSelected,
  mapClipboard,
  relayClipboard,
  selectedBranches,
  writeBranch,
  writeMapBlock,
} from '../clipboard';
import { useFileSession } from '../hooks/use-file-session';
import { useLook } from '../hooks/use-look';
import { useMenuKeys } from '../hooks/use-menu-keys';
import { menuItems } from '../menu-items';
import type { EditorStore } from '../state';
import { AdjustHud } from './AdjustHud';
import { KeyHintBar } from './KeyHintBar';
import { MainMenu, type MainMenuHandle } from './MainMenu';
import { ShortcutHelp } from './ShortcutHelp';
import './chrome.css';
import { MapViewport, type MapViewportHandle } from './MapViewport';
import { RecentStart } from './RecentStart';
import { SearchBar } from './SearchBar';

interface Props {
  store: EditorStore;
  platform: EditorPlatform;
  measureText: MeasureText;
  profile: RenderProfile;
  onLayout?: (report: LayoutReport) => void;
  onScale?: (scale: number) => void;
  /** The host's link for autosave and saving on close. */
  host?: HostLink;
  /** Shown on the status line at start (a draft opened again). */
  notice?: string;
  /** Focus the map at start (`MountOptions.autoFocus`). */
  autoFocus?: boolean;
}

/** How long a status message stays on the hint line. */
const STATUS_TIME = 8000;

/**
 * A search in progress. `index`: the match shown now, -1 before the first. `target` is a new
 * object each step, so the map brings the node into view again even when it is the same one.
 */
interface Search {
  query: string;
  index: number;
  target: { id: NodeId } | null;
}

/**
 * The editor: the map alone with ≡ and one hint line. It ties the map's commands and the
 * inline edit to the look (`useLook`), the file (`useFileSession`) and the frame's keys
 * (`useMenuKeys`).
 */
export function MindMapEditor({
  store,
  platform,
  measureText,
  profile,
  onLayout,
  onScale,
  host,
  notice = '',
  autoFocus = false,
}: Props) {
  const m = useMessages();
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const look = useLook(profile, state);
  const { options, fileSettings } = look;
  const [scale, setScale] = useState(1);
  const [status, setStatus] = useState(notice);
  const [helpOpen, setHelpOpen] = useState(false);
  const menuRef = useRef<MainMenuHandle>(null);
  const viewportRef = useRef<MapViewportHandle>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const mounted = useRef(true);
  const focusMap = () => viewportRef.current?.focus();

  const [inline, setInline] = useState<InlineEdit | null>(null);
  const [search, setSearch] = useState<Search | null>(null);
  /** The words of the last search, offered again by the next Ctrl+F. */
  const lastQuery = useRef('');
  /** Esc ended the search: the view goes back once the map is laid out with its folds again. */
  const restoreAfterSearch = useRef(false);
  const matches = useMemo(
    () => (search ? searchMatches(state.document.root, search.query) : []),
    [search?.query, state.document.root],
  );
  const searchId = search && search.index >= 0 ? matches[search.index] : undefined;
  const searchHits = useMemo(() => new Set(matches), [matches]);
  // While typing, the map is laid out with the draft text so the node grows with it. The draft
  // never enters the document or history until it is committed. While searching, the way to the
  // match shown is open in the layout only; the document's folds change if the search ends there.
  const layoutRoot = inline
    ? withText(state.document.root, inline.id, inline.draft)
    : search
      ? withPathOpen(state.document.root, searchId)
      : state.document.root;
  // The node being typed into is laid out at the wrap width, so the text grows inside it and the
  // map holds still until the commit fits it to its text. A node with shown children keeps its
  // width, since widening it would push its whole branch out and back.
  const editedNode = inline ? findNode(layoutRoot, inline.id)?.node : undefined;
  const reserveId =
    editedNode && (inline?.fresh || editedNode.fold || !editedNode.children.length)
      ? editedNode.id
      : undefined;
  const layout = useMemo(
    () => layoutTree(layoutRoot, options, measureText, reserveId),
    [layoutRoot, options, measureText, reserveId],
  );

  const file = useFileSession({
    store,
    state,
    platform,
    host,
    fileSettings,
    mounted,
    setStatus,
    commitTyping: () => {
      if (inline) finishInline(inline.draft);
    },
    focusMap,
  });
  const keys = useMenuKeys({
    menuRef,
    typing: inline !== null,
    helpOpen,
    startShown: file.startShown,
    closeStart: file.closeStart,
  });

  useEffect(() => {
    onLayout?.({ profile, options, metrics: measureLayout(layout) });
  }, [onLayout, profile, options, layout]);

  useEffect(() => {
    onScale?.(scale);
  }, [onScale, scale]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(''), STATUS_TIME);
    return () => window.clearTimeout(timer);
  }, [status]);

  // Once, at start: without it no key reaches the map until it is clicked. Focus already
  // somewhere else (the host put it there) is left alone.
  useEffect(() => {
    if (!autoFocus) return;
    // The map's own document: only hosts that are one window per map ask for this.
    const doc = rootRef.current?.ownerDocument;
    if (!doc) return;
    const active = doc.activeElement;
    if (!active || active === doc.body) viewportRef.current?.focus();
  }, []);

  // Ctrl+, works wherever focus is, as the file keys do.
  const hostSettings = platform.settings;
  const settingsKey = Boolean(hostSettings?.key);
  useEffect(() => {
    if (!hostSettings?.key) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || !isSettingsShortcut(event)) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) hostSettings.open();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [hostSettings]);

  const startInline = useCallback(
    (id: NodeId, fresh: boolean) => {
      const node = findNode(store.getSnapshot().document.root, id)?.node;
      if (!node) return;
      store.select(id);
      setInline({ id, draft: node.text, fresh });
    },
    [store],
  );

  /** Commit (`text`) or cancel (`null`) the inline edit; `next` continues with a new child. */
  function finishInline(text: string | null, next?: InlineNext) {
    if (!inline) return;
    setInline(null);
    if (text !== null && text.trim()) {
      store.dispatch({ type: 'set-text', id: inline.id, text }, { amend: inline.fresh });
    } else if (inline.fresh) {
      // A node added for typing and left empty or cancelled is taken back with its add.
      store.undo();
    }
    if (next) action(next);
    else focusMap();
  }

  const edit = useCallback((id: NodeId) => startInline(id, false), [startInline]);

  /** Ctrl+F: the view is saved for Esc, and the last words are offered again. */
  function openSearch() {
    if (search || inline) return;
    viewportRef.current?.markView();
    setSearch({ query: lastQuery.current, index: -1, target: null });
  }

  /** Show the match at `index` of `found`: it becomes the selection, in view. */
  function showMatch(query: string, found: readonly NodeId[], index: number) {
    const id = found[index];
    if (id !== undefined) store.select(id);
    setSearch({ query, index, target: id === undefined ? null : { id } });
  }

  function searchQuery(query: string) {
    lastQuery.current = query;
    const found = searchMatches(store.getSnapshot().document.root, query);
    if (found.length) showMatch(query, found, 0);
    else setSearch((current) => current && { ...current, query, index: -1 });
  }

  function searchStep(step: 1 | -1) {
    if (!search || !matches.length) return;
    showMatch(search.query, matches, stepMatch(search.index, matches.length, step));
  }

  /** Esc: back to the view and selection before the search; the folds never changed. */
  function cancelSearch() {
    setSearch(null);
    restoreAfterSearch.current = true;
    focusMap();
  }

  /** Ending on the match: the way to it stays open, as one step undo takes back. */
  function keepSearch(refocus: boolean) {
    if (searchId !== undefined) store.dispatch({ type: 'reveal', id: searchId });
    setSearch(null);
    if (refocus) focusMap();
  }

  // After the map has its own folds again (its layout effects run before this one).
  useLayoutEffect(() => {
    if (search || !restoreAfterSearch.current) return;
    restoreAfterSearch.current = false;
    viewportRef.current?.backView();
  }, [search]);

  /** Copies the selected branches; `then` says how it went on the hint line. */
  function copyBranches(write: () => Promise<void>, done: string) {
    write().then(
      () => mounted.current && setStatus(done),
      () => mounted.current && setStatus(m.status.copyFailed),
    );
  }

  function action(name: ToolbarAction) {
    const id = store.getSnapshot().selectedId;
    // Only these act on a multi-selection; anything else goes on from the cursor alone.
    const together =
      name === 'delete' ||
      name === 'cut' ||
      name === 'copy' ||
      name === 'copy-markdown' ||
      name === 'copy-block' ||
      name === 'highlight';
    if (!together && name !== 'help' && name !== 'search') store.select(id);
    if (name === 'edit') {
      edit(id);
      return;
    }
    if (name === 'help') {
      setHelpOpen(true);
      return;
    }
    if (name === 'search') {
      openSearch();
      return;
    }
    if (name === 'highlight') {
      const { selection, document } = store.getSnapshot();
      // Inside an emphasized branch there is nothing to toggle: say where the emphasis is.
      const cover = selection.length === 1 ? coveringHighlight(document.root, id) : undefined;
      if (cover) setStatus(m.status.inHighlight(cover.text.split('\n')[0] ?? ''));
      else store.dispatch({ type: 'toggle-highlight', id, ids: selection });
    } else if (name === 'delete') {
      deleteSelected(store);
    } else if (name === 'cut') {
      const snapshot = store.getSnapshot();
      const branches = selectedBranches(snapshot, true);
      // Deleted only once the branches are on the clipboard, so a failed write loses nothing.
      if (branches.length) {
        writeBranch(branches, 'plain').then(
          () => deleteSelected(store, snapshot),
          () => mounted.current && setStatus(m.status.cutFailed),
        );
      }
    } else if (name === 'copy-block') {
      const snapshot = store.getSnapshot();
      const branches = selectedBranches(snapshot);
      if (branches.length)
        copyBranches(
          () => writeMapBlock(snapshot.document.root, branches, fileSettings),
          m.status.copiedBlock,
        );
    } else if (name === 'copy' || name === 'copy-markdown') {
      const branches = selectedBranches(store.getSnapshot());
      const markdown = name === 'copy-markdown';
      if (branches.length)
        copyBranches(
          () => writeBranch(branches, markdown ? 'markdown' : 'plain'),
          markdown ? m.status.copiedMarkdown : m.status.copied,
        );
    }
    // Camera moves keep the selection and return focus to the map, so arrows continue from it.
    // The whole map is a fresh start: arrows go on from the root. Esc brings back the view and
    // the selection before it, since the fit saves both first.
    else if (name === 'fit') {
      viewportRef.current?.fit();
      store.select(store.getSnapshot().document.root.id);
    } else if (name === 'fit-branch') viewportRef.current?.fitBranch();
    else if (name === 'root') store.select(store.getSnapshot().document.root.id);
    else if (name === 'focus') store.dispatch({ type: 'focus', id });
    else if (name === 'expand-all')
      store.dispatch({ type: 'expand-to', id, levels: Number.POSITIVE_INFINITY });
    else if (isExpand(name)) store.dispatch({ type: 'expand-to', id, levels: expandLevel(name) });
    else if (name === 'undo') {
      if (!viewportRef.current?.undoView(store.undoDepth())) store.undo();
    } else if (name === 'redo') store.redo();
    else {
      const types = {
        child: 'add-child',
        sibling: 'add-sibling',
        'sibling-before': 'add-sibling-before',
        fold: 'toggle-fold',
        duplicate: 'duplicate',
      } as const;
      const command: EditCommand = { type: types[name], id };
      store.dispatch(command);
      const added =
        (name === 'child' || name === 'sibling' || name === 'sibling-before') &&
        store.getSnapshot().selectedId !== id;
      if (added) {
        startInline(store.getSnapshot().selectedId, true);
        return;
      }
    }
    focusMap();
  }

  async function openText() {
    try {
      const source = await platform.openTextDocument();
      if (!mounted.current || !source) return;
      store.importText(source);
      setStatus(m.status.importedText);
    } catch (error) {
      if (mounted.current) setStatus(errorText(m, error, m.status.loadFailed));
    }
  }

  const items = menuItems(m, {
    files: file.files,
    openable: file.openable,
    saveAsShown: file.saveAsShown,
    fileHint: file.fileHint,
    recent: file.recent,
    settings: Boolean(hostSettings),
    settingsKey,
    run: {
      newFile: () => void file.newFile(),
      openFile: () => void file.openFile(),
      save: (saveAs) => void file.save(saveAs),
      openText: () => void openText(),
      openRecent: (recent) => void file.openRecent(recent),
      fit: () => action('fit'),
      fitBranch: () => action('fit-branch'),
      actual: () => {
        viewportRef.current?.actual();
        focusMap();
      },
      resetLook: () => {
        look.reset();
        setStatus(m.status.lookReset);
        focusMap();
      },
      openSettings: () => hostSettings?.open(),
      help: () => setHelpOpen(true),
    },
  });

  const clipboard = mapClipboard(
    store,
    () => viewportRef.current?.dragging() ?? false,
    () => viewportRef.current?.focus(),
  );
  const clipboardRef = useRef(clipboard);
  clipboardRef.current = clipboard;
  // Clipboard events aimed outside the editor while it holds focus (Obsidian aims them at body).
  useEffect(() => {
    const root = rootRef.current;
    return root ? relayClipboard(root, () => clipboardRef.current) : undefined;
  }, []);

  const mode: HintMode = inline ? 'editing' : search ? 'search' : (keys.held ?? 'map');
  return (
    <div
      ref={rootRef}
      className="mindmap-editor minimal"
      style={mapFontStyle(profile)}
      {...keys.handlers}
      {...clipboard}
    >
      <div className="editor-body">
        <MapViewport
          ref={viewportRef}
          store={store}
          state={state}
          layout={layout}
          options={options}
          profile={profile}
          onAction={action}
          onEdit={edit}
          onScale={setScale}
          wheelAdjust={look.wheelAdjust}
          viewRoot={search ? layoutRoot : state.document.root}
          searchHits={search ? searchHits : undefined}
          searchTarget={search?.target ?? null}
          inline={
            inline && {
              edit: inline,
              onChange: (draft) => setInline((current) => current && { ...current, draft }),
              onCommit: (next) => finishInline(inline.draft, next),
              onCancel: () => finishInline(null),
            }
          }
        />
        <KeyHintBar hints={keyHints(m, mode)} tail={wheelHints(m)} status={status} />
      </div>
      <MainMenu
        ref={menuRef}
        items={items}
        name={
          file.files
            ? state.file.name + (platform.drafts && !file.linked ? m.host.draft : '')
            : state.document.sourceName
        }
        dirty={file.files && file.dirty}
        onClose={focusMap}
      />
      {search && (
        <SearchBar
          query={search.query}
          at={search.index + 1}
          total={matches.length}
          onQuery={searchQuery}
          onStep={searchStep}
          onCancel={cancelSearch}
          onKeep={keepSearch}
        />
      )}
      {look.adjusting && <AdjustHud adjusting={look.adjusting} />}
      {file.startShown && (
        <RecentStart
          files={file.recent}
          onOpen={(recent) => void file.openRecent(recent)}
          onClose={() => {
            file.closeStart();
            focusMap();
          }}
        />
      )}
      {helpOpen && (
        <ShortcutHelp
          groups={helpGroups(m, { files: file.fileKeyActions, menu: true, settings: settingsKey })}
          onClose={() => {
            setHelpOpen(false);
            focusMap();
          }}
        />
      )}
    </div>
  );
}
