import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from 'react';
import type { NodeId } from '../../core/document';
import type { PositionedNode } from '../../layout/types';
import type { EditorStore } from '../state';
import { AutoPanLoop, edgePanVelocity } from '../../camera/auto-pan';
import type { CameraControls } from './use-camera';
import type { Camera } from '../../camera/camera';
import {
  DRAG_SLOP,
  resolveDrop,
  startDrag,
  updateDrag,
  type DragSession,
  type DropTarget,
} from '../model/drag-session';

interface PanSession {
  pointerId: number;
  startX: number;
  startY: number;
  camera: Camera;
}

export interface PointerGestures {
  /** Where the drag in progress would drop, if anywhere. */
  dropTarget: DropTarget | null;
  /** Node being dragged, once it has moved past the threshold. */
  dragSourceId: NodeId | null;
  panning: boolean;
  nodePointerDown: (event: PointerEvent<SVGGElement>, id: NodeId) => void;
  /** Esc during a drag: drop nothing. Returns whether a drag was cancelled. */
  cancelDrag: () => boolean;
  /** Handlers for the viewport element, which captures the pointer during a gesture. */
  viewport: {
    onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    onPointerMove: (event: PointerEvent<HTMLElement>) => void;
    onPointerUp: (event: PointerEvent<HTMLElement>) => void;
    onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
    onLostPointerCapture: (event: PointerEvent<HTMLElement>) => void;
  };
}

interface DragView {
  /** Camera when the node was pressed; Esc goes back to it. */
  camera: Camera;
  /** Latest pointer position (client px), to resolve the drop again as the map pans. */
  clientX: number;
  clientY: number;
  /** Auto-pan is on; a press inside an edge band turns it on only after leaving the band. */
  armed: boolean;
}

/**
 * Background drag pans; node drag selects and, once moved, moves the branch to the drop.
 * Dragging a node to a viewport edge pans the map (see `auto-pan.ts`). `dragLock` is true from
 * the press on a node until the drag ends, so the viewport can ignore other keys and the wheel.
 */
export function usePointerGestures(
  elementRef: RefObject<HTMLElement | null>,
  store: EditorStore,
  cameraControls: CameraControls,
  nodes: readonly PositionedNode[],
  dragLock: { current: boolean },
): PointerGestures {
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [dragSourceId, setDragSourceId] = useState<NodeId | null>(null);
  const [panning, setPanning] = useState(false);
  const drag = useRef<DragSession | null>(null);
  const pan = useRef<PanSession | null>(null);
  // The drop on pointerup reads this, not the state: the last move can set a new target just
  // before pointerup, with no render in between to refresh the handler's copy of the state.
  const drop = useRef<DropTarget | null>(null);
  const setDrop = (next: DropTarget | null) => {
    drop.current = next;
    setDropTarget(next);
  };
  const view = useRef<DragView | null>(null);
  // Pointer position relative to the viewport, or null without one.
  const viewportPoint = () => {
    const element = elementRef.current;
    const current = view.current;
    if (!element || !current) return null;
    const rect = element.getBoundingClientRect();
    return {
      point: { x: current.clientX - rect.left, y: current.clientY - rect.top },
      size: { width: rect.width, height: rect.height },
    };
  };
  const latest = useRef({ cameraControls, nodes });
  latest.current = { cameraControls, nodes };
  const [autoPan] = useState(
    () =>
      new AutoPanLoop(
        () => {
          const at = viewportPoint();
          return at && view.current?.armed ? edgePanVelocity(at.point, at.size) : { x: 0, y: 0 };
        },
        (dx, dy) => latest.current.cameraControls.panBy(dx, dy),
      ),
  );
  useEffect(() => () => autoPan.stop(), [autoPan]);

  // Resolve the drop for the latest pointer position under the current camera.
  const resolveAtPointer = () => {
    const current = drag.current;
    const at = viewportPoint();
    if (!current?.moved || !at) return;
    const { camera } = cameraControls;
    setDrop(
      resolveDrop(
        store.getSnapshot().document.root,
        nodes,
        current.sourceId,
        { x: (at.point.x - camera.x) / camera.scale, y: (at.point.y - camera.y) / camera.scale },
        camera.scale,
      ),
    );
  };
  // The map moved under a still pointer (auto-pan): the drop is wherever the pointer is now.
  useLayoutEffect(resolveAtPointer, [cameraControls.camera]);

  function reset(pointerId: number) {
    const element = elementRef.current;
    autoPan.stop();
    view.current = null;
    dragLock.current = false;
    drag.current = null;
    pan.current = null;
    setDrop(null);
    setDragSourceId(null);
    setPanning(false);
    if (element?.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId);
  }

  return {
    dropTarget,
    dragSourceId,
    panning,
    cancelDrag() {
      const current = drag.current;
      if (!current?.moved) return false;
      const start = view.current?.camera;
      reset(current.pointerId);
      if (start) cameraControls.pan(start, 0, 0);
      return true;
    },
    nodePointerDown(event, id) {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      // Ctrl+click (Cmd on macOS) adds or takes out the node, and starts no drag.
      if (event.ctrlKey || event.metaKey) {
        store.toggleSelect(id);
        elementRef.current?.focus();
        return;
      }
      store.select(id);
      elementRef.current?.focus();
      drag.current = startDrag(id, event.pointerId, event.clientX, event.clientY);
      view.current = {
        camera: cameraControls.camera,
        clientX: event.clientX,
        clientY: event.clientY,
        armed: false,
      };
      const at = viewportPoint();
      if (view.current && at) {
        const { x, y } = edgePanVelocity(at.point, at.size);
        view.current.armed = !x && !y;
      }
      dragLock.current = true;
      elementRef.current?.setPointerCapture(event.pointerId);
    },
    viewport: {
      onPointerDown(event) {
        if (event.button !== 0) return;
        event.currentTarget.focus();
        pan.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          camera: cameraControls.camera,
        };
        setPanning(true);
        event.currentTarget.setPointerCapture(event.pointerId);
      },
      onPointerMove(event) {
        const currentPan = pan.current;
        if (currentPan?.pointerId === event.pointerId) {
          cameraControls.pan(
            currentPan.camera,
            event.clientX - currentPan.startX,
            event.clientY - currentPan.startY,
          );
        }
        if (!drag.current || drag.current.pointerId !== event.pointerId) return;
        const currentDrag = updateDrag(drag.current, event.clientX, event.clientY);
        drag.current = currentDrag;
        const currentView = view.current;
        if (currentView) {
          currentView.clientX = event.clientX;
          currentView.clientY = event.clientY;
          if (!currentView.armed) {
            const at = viewportPoint();
            const velocity = at && edgePanVelocity(at.point, at.size);
            currentView.armed = !!velocity && !velocity.x && !velocity.y;
          }
        }
        if (!currentDrag.moved) return;
        setDragSourceId(currentDrag.sourceId);
        autoPan.start();
        resolveAtPointer();
      },
      onPointerUp(event) {
        // A click on the background, not a pan, ends a multi-selection on its cursor.
        const press = pan.current;
        if (
          press?.pointerId === event.pointerId &&
          Math.hypot(event.clientX - press.startX, event.clientY - press.startY) <= DRAG_SLOP
        ) {
          store.select(store.getSnapshot().selectedId);
        }
        const current = drag.current;
        const target = drop.current;
        if (current?.pointerId === event.pointerId && current.moved && target) {
          const { parentId, index, side } = target;
          store.dispatch(
            { type: 'move', id: current.sourceId, parentId, index, ...(side && { side }) },
            // Keep the new parent still: it is where the pointer is, not where the node was.
            { anchorId: parentId },
          );
        }
        reset(event.pointerId);
      },
      onPointerCancel(event) {
        reset(event.pointerId);
      },
      onLostPointerCapture(event) {
        if (drag.current || pan.current) reset(event.pointerId);
      },
    },
  };
}
