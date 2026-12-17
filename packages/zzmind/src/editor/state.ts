import { executeCommand, type EditCommand } from '../core/commands';
import {
  contains,
  findNode,
  nextSerial,
  type MindMapDocument,
  type NodeId,
} from '../core/document';
import { History } from '../core/history';
import { parseIndented } from '../core/text-format';
import { DEFAULT_MESSAGES } from '../i18n/messages';
import type { FileLink, TextSource } from '../platform/contracts';
import {
  markdownName,
  untitledSession,
  type DocumentTexts,
  type FileSession,
  type LoadedMap,
} from './file-session';

interface SessionSnapshot {
  document: MindMapDocument;
  selectedId: NodeId;
}
/**
 * A history entry: the session before a change, and the node the camera kept still for that
 * change, so undo and redo keep the same node still (a drop keeps the new parent in place).
 */
interface HistoryEntry extends SessionSnapshot {
  anchorId?: NodeId | undefined;
}
export interface EditorState extends SessionSnapshot {
  /**
   * The selected nodes in the order they were added; it always holds
   * `selectedId`, the cursor, last added. One node in all but a Ctrl+click selection. Not part
   * of history: any document change goes back to the cursor alone.
   */
  selection: readonly NodeId[];
  canUndo: boolean;
  canRedo: boolean;
  layoutChange: { revision: number; anchorId: NodeId; fit: boolean };
  file: FileSession;
  /**
   * The document as last opened or saved. Undo hands back the same objects, so undoing to it
   * makes the map clean again.
   */
  saved: MindMapDocument;
}

/** One instance per mounted editor: no module-level document or listeners. */
export class EditorStore {
  private history = new History<HistoryEntry>();
  private fileRevision = 0;
  private listeners = new Set<() => void>();
  private serial: number;
  private state: EditorState;

  /**
   * `texts`: what a new map, node and file start with, in the language of the screen. They
   * follow it from then on (`setTexts`); what is in the document already stays.
   */
  constructor(
    document: MindMapDocument,
    private texts: DocumentTexts = DEFAULT_MESSAGES.document,
  ) {
    this.serial = nextSerial(document.root);
    const initial = structuredClone(document);
    this.state = {
      document: initial,
      selectedId: document.root.id,
      selection: [document.root.id],
      canUndo: false,
      canRedo: false,
      layoutChange: { revision: 0, anchorId: document.root.id, fit: true },
      file: untitledSession(markdownName(document.sourceName)),
      saved: initial,
    };
  }

  setTexts = (texts: DocumentTexts): void => {
    this.texts = texts;
  };

  getSnapshot = (): EditorState => this.state;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private snapshot(): SessionSnapshot {
    return { document: this.state.document, selectedId: this.state.selectedId };
  }

  private publish(snapshot: SessionSnapshot, fit = false, anchorId?: NodeId): void {
    this.state = {
      ...this.state,
      document: snapshot.document,
      selectedId: snapshot.selectedId,
      selection: [snapshot.selectedId],
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
      layoutChange: {
        revision: this.state.layoutChange.revision + 1,
        anchorId: anchorId ?? this.state.selectedId,
        fit,
      },
    };
    this.listeners.forEach((listener) => listener());
  }

  /** Select the node alone, ending a multi-selection. */
  select = (id: NodeId): void => {
    const { selectedId, selection, document } = this.state;
    if ((selectedId === id && selection.length === 1) || !findNode(document.root, id)) return;
    this.state = { ...this.state, selectedId: id, selection: [id] };
    this.listeners.forEach((listener) => listener());
  };

  /**
   * Ctrl+click: add the node, or take it out if it is selected. The last
   * node stays, the root never joins others, and a node inside a selected branch is already
   * selected with it. Adding a branch takes out the selected nodes inside it. The cursor is the
   * node added last.
   */
  toggleSelect = (id: NodeId): void => {
    const { document, selection, selectedId } = this.state;
    const { root } = document;
    const found = findNode(root, id);
    if (!found || id === root.id) return;
    let next: NodeId[];
    let cursor = selectedId;
    if (selection.includes(id)) {
      if (selection.length === 1) return;
      next = selection.filter((other) => other !== id);
      if (cursor === id) cursor = next[next.length - 1]!;
    } else {
      const picked = selection.filter((other) => other !== root.id);
      const inPicked = (other: NodeId) => {
        const branch = findNode(root, other)?.node;
        return !!branch && contains(branch, id);
      };
      if (picked.some(inPicked)) return;
      next = [...picked.filter((other) => !contains(found.node, other)), id];
      cursor = id;
    }
    this.state = { ...this.state, selectedId: cursor, selection: next };
    this.listeners.forEach((listener) => listener());
  };

  /**
   * `amend` folds the command into the latest history entry, e.g. typing the text of a node
   * just added, so one undo removes both. `anchorId` is the node the camera keeps in place
   * (the selection by default), e.g. the new parent after a drop.
   */
  dispatch = (command: EditCommand, options?: { amend?: boolean; anchorId?: NodeId }): void => {
    const result = executeCommand(
      this.state.document,
      command,
      () => String(++this.serial),
      this.texts.newNode,
    );
    if (!result) return;
    if (!options?.amend || !this.history.canUndo)
      this.history.record({ ...this.snapshot(), anchorId: options?.anchorId });
    this.publish(result, false, options?.anchorId);
  };

  /** Document history depth, see `ViewHistory`. */
  undoDepth = (): number => this.history.depth;

  undo = (): void => {
    const current: HistoryEntry = this.snapshot();
    const previous = this.history.undo(current);
    if (!previous) return;
    // Redo of this change keeps the same node still.
    current.anchorId = previous.anchorId;
    this.publish(
      previous,
      previous.document.sourceName !== this.state.document.sourceName,
      previous.anchorId,
    );
  };

  redo = (): void => {
    const current: HistoryEntry = this.snapshot();
    const next = this.history.redo(current);
    if (!next) return;
    current.anchorId = next.anchorId;
    this.publish(next, next.document.sourceName !== this.state.document.sourceName, next.anchorId);
  };

  /**
   * A bundled sample: undo takes it back like an edit. It has no file, so saving asks for one.
   * Its own file session is not undone with it.
   */
  importText = (source: TextSource): void => {
    const root = parseIndented(source.text);
    this.serial = Math.max(this.serial, nextSerial(root));
    this.history.record(this.snapshot());
    const document = { root, sourceName: source.name };
    this.state = {
      ...this.state,
      file: untitledSession(markdownName(source.name), ++this.fileRevision),
      saved: document,
    };
    this.publish({ document, selectedId: root.id }, true);
  };

  /**
   * An opened file or a new map replaces the session: history starts over.
   * `unsaved` (a draft opened again) starts the map as changed: no file holds it yet.
   */
  load = (
    { root, file }: Pick<LoadedMap, 'root' | 'file'>,
    { unsaved = false }: { unsaved?: boolean } = {},
  ): void => {
    this.serial = Math.max(this.serial, nextSerial(root));
    this.history = new History<HistoryEntry>();
    const document = { root, sourceName: file.name };
    this.state = {
      ...this.state,
      file: { ...file, revision: ++this.fileRevision },
      // Never the same object as the document, so the map stays changed until it is saved.
      saved: unsaved ? { ...document } : document,
    };
    this.publish({ document, selectedId: root.id }, true);
  };

  newMap = (): void => {
    const root = { id: String(++this.serial), text: this.texts.center, children: [] };
    this.load({ root, file: untitledSession(this.texts.untitled) });
  };

  /**
   * After a save: `written` (the document when the save began; edits may have followed during
   * the write) is now the file's, and Ctrl+S writes to `link`.
   */
  /** The file was renamed or moved outside (an Obsidian rename): the same file, a new name. */
  renameFile = (name: string): void => {
    if (this.state.file.name === name) return;
    this.state = { ...this.state, file: { ...this.state.file, name } };
    this.listeners.forEach((listener) => listener());
  };

  /** The draft that keeps this map (null: none, e.g. after the map was discarded or undone). */
  setDraft = (draft: string | null): void => {
    if (this.state.file.draft === draft) return;
    this.state = { ...this.state, file: { ...this.state.file, draft } };
    this.listeners.forEach((listener) => listener());
  };

  markSaved = (
    link: FileLink,
    settings: FileSession['settings'],
    written: MindMapDocument,
  ): void => {
    const { file } = this.state;
    this.state = {
      ...this.state,
      // In its file now, the map no longer needs its draft.
      file: { ...file, name: link.name, link, settings, readOnly: false, draft: null },
      // Kept as the same object, so undo can come back to it as saved.
      saved: written,
    };
    this.listeners.forEach((listener) => listener());
  };
}
