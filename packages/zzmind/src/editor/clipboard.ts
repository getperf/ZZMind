import { excerptMap, findNode, pickedBranches, type MindMapNode } from '../core/document';
import { fenceBlock, serializeBlock, type MapSettings } from '../core/persistent-format';
import { exportBranches, exportBranchHtml, parseOutline } from '../core/text-format';
import type { EditorState, EditorStore } from './state';

/**
 * What copy, cut and delete act on: the selected branch, or with several
 * selected, their branches in document order. `cuttable` leaves out the root, which stays.
 */
export function selectedBranches(
  { document, selectedId, selection }: Pick<EditorState, 'document' | 'selectedId' | 'selection'>,
  cuttable = false,
): MindMapNode[] {
  if (selection.length > 1) return pickedBranches(document.root, selection);
  const location = findNode(document.root, selectedId);
  return location && (!cuttable || location.parent) ? [location.node] : [];
}

/**
 * Delete what `selectedBranches(state, true)` gave: one history entry. `from` is the selection
 * when the delete was asked for, for a cut that deletes only after the clipboard write.
 */
export function deleteSelected(
  store: EditorStore,
  from: Pick<EditorState, 'selectedId' | 'selection'> = store.getSnapshot(),
): void {
  const { selectedId, selection } = from;
  store.dispatch(
    selection.length > 1
      ? { type: 'delete-many', id: selectedId, ids: selection }
      : { type: 'delete', id: selectedId },
  );
}

interface MapClipboardEvent {
  target: EventTarget | null;
  clipboardData: Pick<DataTransfer, 'getData' | 'setData'> | null;
  preventDefault: () => void;
}

/** Where the browser's own copy and paste apply: text boxes and editable text. */
const TEXT_FIELD =
  'textarea, input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button]), [contenteditable]:not([contenteditable=false])';

const inTextField = (target: EventTarget | null): boolean =>
  !!target &&
  typeof (target as Element).closest === 'function' &&
  !!(target as Element).closest(TEXT_FIELD);

/**
 * Cut, copy and paste of branches, taken anywhere in the editor except text boxes,
 * which keep the browser's behaviour. Focus is often left on a toolbar button or the sample
 * list, so the map itself need not hold it. Nothing happens while a drag holds the map. The
 * events' `clipboardData` needs no clipboard permission, so the platform contract stays as it is.
 */
export function mapClipboard(store: EditorStore, locked: () => boolean, done?: () => void) {
  const own = (event: MapClipboardEvent) =>
    !inTextField(event.target) && !locked() && !!event.clipboardData;
  return {
    onCopy(event: MapClipboardEvent) {
      if (!own(event)) return;
      const branches = selectedBranches(store.getSnapshot());
      if (!branches.length) return;
      event.preventDefault();
      event.clipboardData!.setData('text/plain', exportBranches(branches));
    },
    /** Copy, then delete the branches: one history entry. The root stays, so nothing is cut. */
    onCut(event: MapClipboardEvent) {
      if (!own(event)) return;
      const branches = selectedBranches(store.getSnapshot(), true);
      if (!branches.length) return;
      event.preventDefault();
      event.clipboardData!.setData('text/plain', exportBranches(branches));
      deleteSelected(store);
      done?.();
    },
    onPaste(event: MapClipboardEvent) {
      if (!own(event)) return;
      event.preventDefault();
      const branches = parseOutline(event.clipboardData!.getData('text/plain'));
      store.dispatch({ type: 'paste-branches', id: store.getSnapshot().selectedId, branches });
      done?.();
    },
  };
}

type MapClipboard = ReturnType<typeof mapClipboard>;

const RELAYED = { copy: 'onCopy', cut: 'onCut', paste: 'onPaste' } as const;

/**
 * Takes the clipboard events that miss the editor while focus is in it: Obsidian's
 * Chromium aims them at `body`, not at the focused map, and handles them itself at the window.
 * Listening at the window's capture phase comes first; an event aimed inside `root` is left to
 * the handlers there, so none is handled twice. Only the editor holding focus takes one, which
 * keeps several maps in one document apart. Returns the removal.
 */
export function relayClipboard(root: HTMLElement, handlers: () => MapClipboard): () => void {
  const document = root.ownerDocument;
  const view = document.defaultView;
  if (!view) return () => {};
  const listen = (type: keyof typeof RELAYED) => {
    const listener = (event: ClipboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.target instanceof view.Node && root.contains(event.target)) return;
      const focus = document.activeElement;
      if (!focus || !root.contains(focus)) return;
      handlers()[RELAYED[type]]({
        target: focus,
        clipboardData: event.clipboardData,
        preventDefault: () => event.preventDefault(),
      });
    };
    view.addEventListener(type, listener, true);
    return () => view.removeEventListener(type, listener, true);
  };
  const removals = (Object.keys(RELAYED) as (keyof typeof RELAYED)[]).map(listen);
  return () => removals.forEach((remove) => remove());
}

/**
 * Copy from the map menu, where no copy event is at hand. `plain` writes the same
 * tab text as Ctrl+C. `markdown` writes `- ` bullets as plain text and nested lists as HTML, so
 * Obsidian, Word and plain editors each get a list. Writing needs no permission prompt right
 * after a click; without `ClipboardItem` only the Markdown text is written.
 */
export async function writeBranch(
  node: MindMapNode | readonly MindMapNode[],
  format: 'plain' | 'markdown',
  clipboard: Pick<Clipboard, 'write' | 'writeText'> = navigator.clipboard,
): Promise<void> {
  const nodes = Array.isArray(node) ? node : [node as MindMapNode];
  if (format === 'plain') return clipboard.writeText(exportBranches(nodes));
  const markdown = exportBranches(nodes, true);
  if (typeof ClipboardItem === 'undefined') return clipboard.writeText(markdown);
  const blob = (type: string, text: string) => new Blob([text], { type });
  return clipboard.write([
    new ClipboardItem({
      'text/plain': blob('text/plain', markdown),
      'text/html': blob('text/html', exportBranchHtml(nodes)),
    }),
  ]);
}

/**
 * 「Obsidian コードブロックとしてコピー」: the branches as a fenced code block with one
 * root, the map's settings on its first line. Plain text only: Obsidian would turn HTML into a
 * bullet list.
 */
export function writeMapBlock(
  root: MindMapNode,
  branches: readonly MindMapNode[],
  settings: MapSettings,
  clipboard: Pick<Clipboard, 'writeText'> = navigator.clipboard,
): Promise<void> {
  return clipboard.writeText(fenceBlock(serializeBlock(excerptMap(root, branches), settings)));
}
