import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
} from 'react';
import type { MindMapNode, NodeId } from '../../core/document';
import type { PositionedNode } from '../../layout/types';
import type { MenuNode, MenuRequest } from '../components/ContextMenu';
import type { EditorState, EditorStore } from '../state';
import type { CameraControls } from './use-camera';

interface Options {
  elementRef: RefObject<HTMLElement | null>;
  store: EditorStore;
  state: EditorState;
  models: ReadonlyMap<NodeId, MindMapNode>;
  positions: ReadonlyMap<NodeId, PositionedNode>;
  camera: CameraControls;
}

// The menu key and Shift+F10 also fire `contextmenu` after the key; that one is skipped.
const KEY_MENU_MS = 600;

/**
 * Opens the map menu: right-click on a node selects it first; on the background it opens the
 * background menu; the menu key or Shift+F10 opens it beside the selected node. Closing returns
 * focus to the map.
 */
export function useContextMenu({ elementRef, store, state, models, positions, camera }: Options) {
  const [request, setRequest] = useState<MenuRequest | null>(null);
  const openedByKey = useRef(0);

  const close = () => {
    setRequest(null);
    elementRef.current?.focus();
  };

  // The wheel moves the map under the menu, so it closes the menu. A left press elsewhere
  // focuses the map, and the menu closes on blur. Revealing a right-clicked node keeps it.
  const open = request !== null;
  useEffect(() => {
    const element = elementRef.current;
    if (!open || !element) return;
    const wheel = () => setRequest(null);
    element.addEventListener('wheel', wheel);
    return () => element.removeEventListener('wheel', wheel);
  }, [open, elementRef]);

  const nodeId = request?.nodeId;
  const model = nodeId ? models.get(nodeId) : undefined;
  const node: MenuNode | undefined = model && {
    isRoot: model.id === state.document.root.id,
    hasChildren: model.children.length > 0,
    count: state.selection.length,
  };

  return {
    request,
    node,
    close,
    bounds: () => ({
      width: elementRef.current?.clientWidth ?? 0,
      height: elementRef.current?.clientHeight ?? 0,
    }),
    onContextMenu(event: MouseEvent<HTMLElement>) {
      event.preventDefault();
      if (Date.now() - openedByKey.current < KEY_MENU_MS) return;
      const target = event.target as Element;
      if (target.closest('.map-context-menu, .inline-editor')) return;
      const id = target.closest('[data-id]')?.getAttribute('data-id') ?? null;
      // A right-click inside a multi-selection keeps it, for the menu of what acts on all of it.
      const { selection } = store.getSnapshot();
      if (id && !(selection.length > 1 && selection.includes(id))) store.select(id);
      const rect = event.currentTarget.getBoundingClientRect();
      setRequest({ x: event.clientX - rect.left, y: event.clientY - rect.top, nodeId: id });
    },
    /** Opens the menu for the menu key or Shift+F10; true when it handled the key. */
    onKeyDown(event: KeyboardEvent<HTMLElement>): boolean {
      if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return false;
      event.preventDefault();
      const placed = positions.get(state.selectedId);
      const { x, y, scale } = camera.camera;
      openedByKey.current = Date.now();
      setRequest({
        x: placed ? x + (placed.x + placed.width) * scale : 0,
        y: placed ? y + (placed.y + placed.height) * scale : 0,
        nodeId: state.selectedId,
      });
      return true;
    },
  };
}
