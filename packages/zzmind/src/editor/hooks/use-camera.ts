import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react';
import type { NodeId } from '../../core/document';
import type { LayoutOptions, LayoutResult, PositionedNode } from '../../layout/types';
import { structureKey, type Camera, type Size } from '../../camera/camera';
import { CameraModel } from '../../camera/camera-model';
import { wheelDelta, type WheelAdjust } from '../../camera/wheel';
import type { EditorState } from '../state';

interface Options {
  state: EditorState;
  layout: LayoutResult;
  options: LayoutOptions;
  positions: Map<NodeId, PositionedNode>;
  onScale: (scale: number) => void;
  onSize?: ((size: Size) => void) | undefined;
  /** Node edited inline: it stays in place while its text relayouts and is kept in view. */
  editingId?: NodeId | undefined;
  /** Document history depth, saved with each fit so Ctrl+Z can interleave the two. */
  undoDepth: () => number;
  /** While true (a node drag), the wheel does nothing. */
  wheelLocked?: RefObject<boolean>;
  /** Shift+wheel and Alt+wheel go here instead of zooming. Unset leaves those wheels to zoom. */
  wheelAdjust?: RefObject<WheelAdjust | null>;
  /**
   * A map inside a scrolling page (the viewer): true leaves this wheel
   * event to the page, untouched. Unset, every wheel over the map is the map's.
   */
  wheelToPage?: RefObject<((event: WheelEvent) => boolean) | null>;
}

export interface CameraControls {
  camera: Camera;
  fit: () => void;
  /** Fit the selected node and its visible descendants. */
  fitBranch: () => void;
  zoom: (factor: number) => void;
  /** Zoom about the viewport center to an absolute scale. */
  zoomTo: (scale: number) => void;
  actual: () => void;
  /**
   * Back to the view before the latest fit (Z / Shift+Z). With `depth` (Ctrl+Z), only a fit
   * saved after the latest edit. Returns the selection of that view, or null when there is
   * nothing to go back to.
   */
  restoreView: (depth?: number) => NodeId | null;
  /** Save the view so Esc and `restoreView` take it back (a search). */
  markView: () => void;
  /** Bring a node into view, zoomed in to `targetScale` if below `minScale`. */
  showNode: (id: NodeId, minScale: number, targetScale: number) => void;
  /** Pan gesture: offset the camera the gesture started from. */
  pan: (start: Camera, dx: number, dy: number) => void;
  /** Offset the current camera within the map's bounds (drag auto-pan, between renders). */
  panBy: (dx: number, dy: number) => void;
}

/**
 * The camera of a map viewport in React: the rules live in `CameraModel` (src/camera); this
 * hands it each layout, the selection, the inline edit, the element's size, the wheel and
 * resizes, before paint, and renders its camera. Layout never depends on it.
 */
export function useCamera(
  elementRef: RefObject<HTMLElement | null>,
  {
    state,
    layout,
    options,
    positions,
    onScale,
    onSize,
    editingId,
    undoDepth,
    wheelLocked,
    wheelAdjust,
    wheelToPage,
  }: Options,
): CameraControls {
  const [model] = useState(() => new CameraModel());
  const camera = useSyncExternalStore(model.subscribe, model.getCamera);
  const structure = useMemo(() => structureKey(state.document.root), [state.document.root]);
  const size = (): Size => ({
    width: elementRef.current?.clientWidth ?? 1,
    height: elementRef.current?.clientHeight ?? 1,
  });
  const center = () => ({ x: size().width / 2, y: size().height / 2 });

  useLayoutEffect(() => {
    model.relayout(
      {
        layout,
        positions,
        options,
        revision: state.layoutChange.revision,
        fit: state.layoutChange.fit,
        anchorId: state.layoutChange.anchorId,
        selectedId: state.selectedId,
        editingId,
        structure,
      },
      size(),
    );
    // Selection alone does not re-run layout or fit the camera.
  }, [layout, options, positions, state.layoutChange, editingId, structure]);

  useLayoutEffect(() => {
    model.editing(editingId, size());
  }, [editingId, positions]);

  useLayoutEffect(() => {
    model.selected(state.selectedId, size());
  }, [state.selectedId, positions]);

  useEffect(() => {
    onScale(camera.scale);
  }, [camera.scale, onScale]);

  useEffect(() => {
    const element = elementRef.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      if (wheelToPage?.current?.(event)) return;
      event.preventDefault();
      if (wheelLocked?.current) return;
      const adjust = wheelAdjust?.current;
      if (adjust && (event.shiftKey || event.altKey) && !event.ctrlKey) {
        adjust(event.shiftKey ? 'wrap' : 'aspect', wheelDelta(event));
        return;
      }
      const rect = element.getBoundingClientRect();
      model.zoomAt(Math.exp(-event.deltaY * 0.001), {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
    };
    element.addEventListener('wheel', wheel, { passive: false });
    const ownerWindow = element.ownerDocument.defaultView;
    let previousSize = { width: element.clientWidth, height: element.clientHeight };
    onSize?.(previousSize);
    const observer = ownerWindow
      ? new ownerWindow.ResizeObserver(() => {
          const nextSize = { width: element.clientWidth, height: element.clientHeight };
          const before = previousSize;
          previousSize = nextSize;
          if (before.width === nextSize.width && before.height === nextSize.height) return;
          onSize?.(nextSize);
          model.resized(before, nextSize);
        })
      : null;
    observer?.observe(element);
    return () => {
      element.removeEventListener('wheel', wheel);
      observer?.disconnect();
    };
  }, [elementRef, onSize, wheelLocked, wheelAdjust, wheelToPage]);

  return {
    camera,
    fit: () => model.fit(size(), undoDepth()),
    fitBranch: () => model.fitBranch(size(), undoDepth()),
    restoreView: (depth) => model.restoreView(size(), depth),
    markView: () => model.markView(undoDepth()),
    showNode: (id, minScale, targetScale) => model.showNode(id, size(), minScale, targetScale),
    zoom: (factor) => model.zoomAt(factor, center()),
    zoomTo: (scale) => model.zoomAt((current) => scale / current.scale, center()),
    actual: () => model.zoomAt((current) => 1 / current.scale, center()),
    pan: (start, dx, dy) => model.pan(start, dx, dy),
    panBy: (dx, dy) => model.panBy(dx, dy, size()),
  };
}
