import { useMessages } from '../../i18n/react';
import {
  forwardRef,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  type RefObject,
} from 'react';
import { useContextMenu } from '../hooks/use-context-menu';
import { flatten, highlightedIds, type MindMapNode, type NodeId } from '../../core/document';
import type { LayoutOptions, LayoutResult } from '../../layout/types';
import { nodeChrome } from '../../render/connectors';
import type { RenderProfile } from '../../render/profile';
import { inlineBox, type InlineEdit, type InlineNext } from '../model/inline-edit';
import { handleMapKey, type ToolbarAction } from '../model/keyboard';
import type { WheelAdjust } from '../../camera/wheel';
import { useCamera } from '../hooks/use-camera';
import { usePointerGestures } from '../hooks/use-pointer-gestures';
import type { Size } from '../../camera/camera';
import type { EditorState, EditorStore } from '../state';
import { ContextMenu } from './ContextMenu';
import { InlineEditor } from './InlineEditor';
import { MapScene } from './MapScene';

export interface MapViewportHandle {
  fit: () => void;
  /** Fit the selected node and its visible descendants. */
  fitBranch: () => void;
  zoom: (factor: number) => void;
  /** Zoom about the viewport center to an absolute scale. */
  zoomTo: (scale: number) => void;
  actual: () => void;
  /** Ctrl+Z: take back a fit made after the latest edit, if any, before undoing the edit. */
  undoView: (depth: number) => boolean;
  /** Save the view and selection, as a fit does (a search starting). */
  markView: () => void;
  /** Back to the latest saved view and its selection (Esc); false with nothing saved. */
  backView: () => boolean;
  focus: () => void;
  /** A drag holds the map: other edits wait until it ends. */
  dragging: () => boolean;
}
interface Props {
  store: EditorStore;
  state: EditorState;
  layout: LayoutResult;
  options: LayoutOptions;
  profile: RenderProfile;
  onAction: (action: ToolbarAction) => void;
  onEdit: (id: NodeId) => void;
  onScale: (scale: number) => void;
  /** Viewport size after mount and each resize, for hosts that need it. */
  onSize?: (size: Size) => void;
  /** Inline edit in progress, drawn as a textarea over the node. */
  inline?: InlineEditing | null;
  /** Shift+wheel (wrap) and Alt+wheel (aspect), read when the wheel turns. */
  wheelAdjust?: RefObject<WheelAdjust | null>;
  /**
   * The tree as laid out, when it differs from the document: a search opens the way to the
   * node it shows without changing the document's folds. The fold buttons follow it.
   */
  viewRoot?: MindMapNode;
  /** Nodes the search found, marked on the map. */
  searchHits?: ReadonlySet<NodeId> | undefined;
  /** The node the search shows now: a new object each step brings it into view again. */
  searchTarget?: { id: NodeId } | null;
}

/** Screen size a search zooms a node's text to, when it would be drawn as grey bars. */
const SEARCH_TEXT_PX = 13;
export interface InlineEditing {
  edit: InlineEdit;
  onChange: (text: string) => void;
  onCommit: (next?: InlineNext) => void;
  onCancel: () => void;
}

/** Composes the camera, pointer gestures and keyboard around the drawn scene. */
export const MapViewport = forwardRef<MapViewportHandle, Props>(function MapViewport(
  {
    store,
    state,
    layout,
    options,
    profile,
    onAction,
    onEdit,
    onScale,
    onSize,
    inline,
    wheelAdjust,
    viewRoot = state.document.root,
    searchHits,
    searchTarget,
  },
  ref,
) {
  const m = useMessages();
  const elementRef = useRef<HTMLElement>(null);
  // From the press on a node until the drag ends: only Esc works, the wheel and menu do not.
  const dragLock = useRef(false);
  const models = useMemo(
    () => new Map(flatten(viewRoot).map((node) => [node.id, node])),
    [viewRoot],
  );
  // Emphasis covers a whole branch: the flagged nodes and everything below them.
  const highlighted = useMemo(() => highlightedIds(state.document.root), [state.document.root]);
  const positions = useMemo(() => new Map(layout.nodes.map((node) => [node.id, node])), [layout]);
  const editingId = inline?.edit.id;
  const camera = useCamera(elementRef, {
    state,
    layout,
    options,
    positions,
    onScale,
    onSize,
    editingId,
    undoDepth: store.undoDepth,
    wheelLocked: dragLock,
    ...(wheelAdjust ? { wheelAdjust } : {}),
  });
  const menu = useContextMenu({ elementRef, store, state, models, positions, camera });
  // A restored view brings back its selection too, like document undo does.
  const restoreView = (depth?: number): boolean => {
    const id = camera.restoreView(depth);
    if (id === null) return false;
    store.select(id);
    return true;
  };
  // After the camera has the new layout (its own layout effects run first, in `useCamera`).
  useLayoutEffect(() => {
    const node = searchTarget ? positions.get(searchTarget.id) : undefined;
    if (!searchTarget || !node) return;
    camera.showNode(
      searchTarget.id,
      profile.camera.textPx / node.fontSize,
      SEARCH_TEXT_PX / node.fontSize,
    );
  }, [searchTarget]);
  const gestures = usePointerGestures(elementRef, store, camera, layout.nodes, dragLock);
  const editedNode = editingId ? positions.get(editingId) : undefined;
  const editedModel = editingId ? models.get(editingId) : undefined;
  const hasChildren = (editedModel?.children.length ?? 0) > 0;

  useImperativeHandle(ref, () => ({
    fit: camera.fit,
    fitBranch: camera.fitBranch,
    zoom: camera.zoom,
    zoomTo: camera.zoomTo,
    actual: camera.actual,
    undoView: (depth) => restoreView(depth),
    markView: camera.markView,
    backView: () => restoreView(),
    focus: () => elementRef.current?.focus(),
    dragging: () => dragLock.current,
  }));

  return (
    <section
      ref={elementRef}
      className={`map-viewport${gestures.panning ? ' panning' : ''}${gestures.dragSourceId ? ' dragging' : ''}`}
      tabIndex={0}
      aria-label={m.screen.map}
      onContextMenu={(event) => {
        if (dragLock.current) event.preventDefault();
        else menu.onContextMenu(event);
      }}
      onKeyDown={(event) => {
        if (dragLock.current) {
          event.preventDefault();
          if (event.key === 'Escape') gestures.cancelDrag();
          return;
        }
        if (menu.onKeyDown(event)) return;
        // Esc ends a multi-selection on its cursor first; the next Esc brings back the view.
        if (event.key === 'Escape' && state.selection.length > 1) {
          event.preventDefault();
          store.select(state.selectedId);
          return;
        }
        if (event.key === 'Escape' && restoreView()) {
          event.preventDefault();
          return;
        }
        handleMapKey(
          {
            ...event,
            key: event.key,
            isComposing: event.nativeEvent.isComposing,
            preventDefault: () => event.preventDefault(),
          },
          store,
          onAction,
          positions,
        );
      }}
      {...gestures.viewport}
      onDoubleClick={(event) => {
        // Ctrl+double-click is two Ctrl+clicks: it changes the selection, not the text.
        if (event.ctrlKey || event.metaKey) return;
        // The pointer is captured by the viewport during a press, so dblclick lands here rather
        // than on the node: find the node under the pointer. The fold button keeps its own click.
        const hit = event.currentTarget.ownerDocument.elementFromPoint(
          event.clientX,
          event.clientY,
        );
        if (!hit || !event.currentTarget.contains(hit) || hit.closest('.fold')) return;
        const id = hit.closest('[data-id]')?.getAttribute('data-id');
        if (id) onEdit(id);
      }}
    >
      <MapScene
        layout={layout}
        models={models}
        highlighted={highlighted}
        positions={positions}
        profile={profile}
        camera={camera.camera}
        selectedId={state.selectedId}
        selection={state.selection}
        searchHits={searchHits}
        drop={gestures.dropTarget}
        dragSourceId={gestures.dragSourceId}
        editingId={editingId}
        onNodePointerDown={gestures.nodePointerDown}
        onEdit={onEdit}
        onFold={(id) => {
          store.select(id);
          store.dispatch({ type: 'toggle-fold', id });
          elementRef.current?.focus();
        }}
      />
      {inline && editedNode && (
        <InlineEditor
          key={inline.edit.id}
          bold={!!editingId && highlighted.has(editingId) && profile.emphasis.bold}
          box={inlineBox(
            editedNode,
            nodeChrome(editedNode, hasChildren, profile.connector),
            hasChildren,
            camera.camera,
            options.wrapEm,
          )}
          value={inline.edit.draft}
          onChange={inline.onChange}
          onCommit={inline.onCommit}
          onCancel={inline.onCancel}
        />
      )}
      {state.selection.length > 1 && (
        <p className="selection-count" role="status">
          {m.screen.selected(state.selection.length)}
          {'\u3000'}Delete・Ctrl+C・Ctrl+X
        </p>
      )}
      {menu.request && (
        <ContextMenu
          request={menu.request}
          node={menu.node}
          bounds={menu.bounds()}
          onAction={onAction}
          onClose={menu.close}
        />
      )}
      <div className="map-info">
        <span className="source-name">{state.document.sourceName}</span>
        <span className="metrics">
          {layout.nodes.length}/{models.size} {m.screen.nodes} · {Math.round(layout.bounds.width)}×
          {Math.round(layout.bounds.height)} px
        </span>
      </div>
    </section>
  );
});
