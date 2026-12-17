import { useMessages } from '../i18n/react';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { findNode, flatten, highlightedIds, type MindMapNode, type NodeId } from '../core/document';
import type { MapBlock } from '../core/persistent-format';
import { layoutTree } from '../layout/antv-layout';
import { DEFAULT_SPACING, type SpacingControl } from '../layout/spacing';
import type { LayoutResult, MeasureText, PositionedNode } from '../layout/types';
import { mapFontStyle, type RenderProfile } from '../render/profile';
import { resolveLayoutOptions } from '../render/resolve';
import { AdjustHud } from '../editor/components/AdjustHud';
import { MapScene } from '../editor/components/MapScene';
import { ShortcutHelp } from '../editor/components/ShortcutHelp';
import { viewerHelpGroups } from '../editor/model/hints';
import { visualTarget, type ArrowKey } from '../editor/model/navigation';
import {
  expandLevel,
  isExpand,
  viewShortcutFor,
  type ToolbarAction,
} from '../editor/model/shortcuts';
import type { Camera, Size } from '../camera/camera';
import { useCamera } from '../editor/hooks/use-camera';
import { useWheelAdjust } from '../editor/hooks/use-wheel-adjust';
import { EditorStore } from '../editor/state';

/** The block's height: the map at its fitted size, within these bounds (px). */
export const VIEWER_HEIGHT = { min: 160, max: 480 };
const PAD = 16;
/** How the viewer starts: its height. The view starts on the whole map. */
export interface StartPlan {
  height: number;
}

/**
 * The start for a laid-out map at `width`: the height the whole map wants when it fits the
 * width, within `maxHeight` (the host gives a share of its pane). `height` is one asked for (the
 * block's `height=`, or a modal's), kept as it is. A large map starts small (its text may be
 * bars); the reader zooms in, or opens it larger.
 */
export function startPlan(
  layout: { bounds: LayoutResult['bounds'] },
  width: number,
  { maxHeight = VIEWER_HEIGHT.max, height }: { maxHeight?: number; height?: number } = {},
): StartPlan {
  const { bounds } = layout;
  const top = Math.max(VIEWER_HEIGHT.min, maxHeight);
  const across = Math.min(1, Math.max(1, width - 2 * PAD) / Math.max(1, bounds.width));
  const wanted = Math.round(bounds.height * across + 2 * PAD);
  return { height: height ?? Math.min(top, Math.max(VIEWER_HEIGHT.min, wanted)) };
}

/** The height the whole map wants at `width`, without the host's bound (kept for callers). */
export function viewerHeight(bounds: LayoutResult['bounds'], width: number): number {
  const scale = Math.min(1, Math.max(0.1, (width - 2 * PAD) / Math.max(1, bounds.width)));
  const wanted = Math.round(bounds.height * scale + 2 * PAD);
  return Math.min(VIEWER_HEIGHT.max, Math.max(VIEWER_HEIGHT.min, wanted));
}

/** What a viewer shows now, to open the same in a larger view. Not written anywhere. */
export interface ViewerState {
  root: MindMapNode;
  spacing: SpacingControl;
  wrapEm: number;
}

const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
const noop = () => {};

export interface ViewerProps {
  map: MapBlock;
  measureText: MeasureText;
  profile: RenderProfile;
  /** Upper bound of a chosen height, read when the block is first laid out (the host's pane). */
  maxHeight?: (() => number) | undefined;
  /** Fill the container (a modal) instead of choosing a height. */
  fill?: boolean | undefined;
  /** Start from this instead of the block (a larger view opened from a block). */
  initial?: ViewerState | undefined;
  /** Enter and the button at the top right: show it larger, from what is shown now. */
  onExpand?: ((state: ViewerState) => void) | undefined;
  /** Esc with no view to bring back: the host lets go (closes a modal). Unset: the map blurs. */
  onLeave?: (() => void) | undefined;
  /** Take focus at start (a modal). */
  autoFocus?: boolean | undefined;
}

const initialState = (map: MapBlock, profile: RenderProfile): ViewerState => ({
  root: map.root,
  spacing: {
    hspace: map.settings.hspace ?? DEFAULT_SPACING.hspace,
    vspace: map.settings.vspace ?? DEFAULT_SPACING.vspace,
    overrides: {},
  },
  wrapEm: map.settings.wrapEm ?? profile.typography.wrapEm,
});

/**
 * Measures the block and plans the start, then shows the map at that height. The
 * map mounts only once the size is known, so its camera starts in the right place.
 */
export function MapViewer(props: ViewerProps) {
  const { map, measureText, profile, maxHeight, fill } = props;
  const [start] = useState(() => props.initial ?? initialState(map, profile));
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [plan, setPlan] = useState<StartPlan | null>(null);

  // A host may render the block before it is in the page: the size comes with the first resize.
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const ownerWindow = element.ownerDocument.defaultView;
    const observer = ownerWindow ? new ownerWindow.ResizeObserver(measure) : null;
    observer?.observe(element);
    return () => observer?.disconnect();
  }, []);

  // Planned once: folding or a resize later does not move the note.
  useLayoutEffect(() => {
    if (plan || size.width <= 0 || (fill && size.height <= 0)) return;
    const options = resolveLayoutOptions(profile, start.spacing, start.wrapEm);
    const layout = layoutTree(start.root, options, measureText);
    const asked = fill ? size.height : map.height;
    setPlan(
      startPlan(layout, size.width, {
        maxHeight: maxHeight?.() ?? VIEWER_HEIGHT.max,
        ...(asked !== undefined ? { height: asked } : {}),
      }),
    );
  }, [plan, size, fill, map, profile, measureText, maxHeight, start]);

  return (
    <div
      ref={ref}
      className={`mindmap-editor mindmap-viewer${fill ? ' fill' : ''}`}
      style={{ ...mapFontStyle(profile), ...(fill || !plan ? {} : { height: plan.height }) }}
    >
      {plan && <ViewerMap {...props} start={start} />}
    </div>
  );
}

interface MapProps extends ViewerProps {
  start: ViewerState;
}

/**
 * A map to look at only: the editor's store, camera,
 * arrows and view keys, with nothing that changes the text. Folds, wrap and gaps change only
 * what is shown and are not kept. It sits in a scrolling page, so the wheel scrolls the page
 * until the map is clicked (and while the pointer stays on it); Ctrl+wheel zooms any time.
 */
function ViewerMap({ measureText, profile, start, onExpand, onLeave, autoFocus }: MapProps) {
  const m = useMessages();
  // The viewer's own copy: folds and the rest happen here and nowhere else.
  const store = useMemo(() => new EditorStore({ root: start.root, sourceName: '' }), [start]);
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const root = state.document.root;
  const [spacing, setSpacing] = useState<SpacingControl>(start.spacing);
  const [wrapEm, setWrapEm] = useState(start.wrapEm);
  const options = useMemo(
    () => resolveLayoutOptions(profile, spacing, wrapEm),
    [profile, spacing, wrapEm],
  );
  const layout = useMemo(
    () => layoutTree(root, options, measureText),
    [root, options, measureText],
  );
  const positions = useMemo(
    () => new Map<NodeId, PositionedNode>(layout.nodes.map((node) => [node.id, node])),
    [layout],
  );
  const models = useMemo(
    () => new Map<NodeId, MindMapNode>(flatten(root).map((node) => [node.id, node])),
    [root],
  );
  const highlighted = useMemo(() => highlightedIds(root), [root]);

  const ref = useRef<HTMLElement>(null);
  const [focused, setFocused] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [panning, setPanning] = useState(false);
  const pan = useRef<{ id: number; x: number; y: number; camera: Camera } | null>(null);
  /** Clicked and the pointer still on the map: the wheel zooms instead of scrolling the note. */
  const wheelOwned = useRef(false);
  const wheelToPage = useRef<((event: WheelEvent) => boolean) | null>(null);
  wheelToPage.current = (event) => !event.ctrlKey && !wheelOwned.current;

  // Shift+wheel and Alt+wheel as in the editor, on this block's own wrap and gaps.
  const { wheelAdjust, adjusting } = useWheelAdjust({ spacing, setSpacing, wrapEm, setWrapEm });

  const camera = useCamera(ref, {
    state,
    layout,
    options,
    positions,
    onScale: noop,
    undoDepth: store.undoDepth,
    wheelAdjust,
    wheelToPage,
  });

  useEffect(() => {
    if (autoFocus) ref.current?.focus({ preventScroll: true });
  }, []);

  const current = (): ViewerState => ({ root: store.getSnapshot().document.root, spacing, wrapEm });
  const expand = onExpand ? () => onExpand(current()) : undefined;

  /** Esc and fits as in the editor: a restored view brings back its selection too. */
  const restoreView = (): boolean => {
    const id = camera.restoreView();
    if (id === null) return false;
    store.select(id);
    return true;
  };

  function run(action: ToolbarAction) {
    const id = store.getSnapshot().selectedId;
    if (action === 'fold') {
      if (findNode(root, id)?.node.children.length) store.dispatch({ type: 'toggle-fold', id });
    } else if (action === 'focus') store.dispatch({ type: 'focus', id });
    else if (action === 'expand-all')
      store.dispatch({ type: 'expand-to', id, levels: Number.POSITIVE_INFINITY });
    else if (isExpand(action))
      store.dispatch({ type: 'expand-to', id, levels: expandLevel(action) });
    else if (action === 'root') store.select(root.id);
    else if (action === 'fit-branch') camera.fitBranch();
    else if (action === 'fit') {
      camera.fit();
      store.select(root.id);
    } else if (action === 'help') setHelpOpen(true);
  }

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      // Nothing to bring back: Esc lets go of the map, and the wheel is the note's again.
      if (!restoreView()) {
        if (onLeave) onLeave();
        else ref.current?.blur();
      }
      return;
    }
    if (
      event.key === 'Enter' &&
      expand &&
      !event.shiftKey &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      event.preventDefault();
      event.stopPropagation();
      expand();
      return;
    }
    const found = findNode(root, state.selectedId);
    if (ARROWS.includes(event.key) && !event.altKey && !event.ctrlKey && !event.metaKey) {
      if (!found) return;
      event.preventDefault();
      event.stopPropagation();
      const target = visualTarget(event.key as ArrowKey, found.node, found.parent, positions);
      if (target && 'unfold' in target) store.dispatch({ type: 'toggle-fold', id: target.unfold });
      else if (target) store.select(target.select);
      return;
    }
    const action = viewShortcutFor(event);
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    run(action);
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    wheelOwned.current = true;
    ref.current?.focus({ preventScroll: true });
    const id = (event.target as Element).closest?.('[data-id]')?.getAttribute('data-id');
    if (id) store.select(id);
    pan.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      camera: camera.camera,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const start = pan.current;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!panning && Math.hypot(dx, dy) < 3) return;
    setPanning(true);
    camera.pan(start.camera, dx, dy);
  };
  const endPan = (event: PointerEvent<HTMLElement>) => {
    if (pan.current?.id !== event.pointerId) return;
    pan.current = null;
    setPanning(false);
  };

  const shownSelection = focused ? state.selection : [];
  return (
    <>
      <section
        ref={ref}
        className={['map-viewport', focused && 'active', panning && 'panning']
          .filter(Boolean)
          .join(' ')}
        tabIndex={0}
        aria-label={m.screen.viewer}
        title={m.screen.viewerTip}
        onFocus={() => setFocused(true)}
        onBlur={(event) => {
          if (event.currentTarget.contains(event.relatedTarget)) return;
          setFocused(false);
          wheelOwned.current = false;
        }}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPan}
        onPointerCancel={endPan}
        onPointerLeave={(event) => {
          if (!pan.current) wheelOwned.current = false;
          endPan(event);
        }}
        onDoubleClick={() => {
          camera.fit();
          store.select(root.id);
        }}
      >
        <MapScene
          layout={layout}
          models={models}
          highlighted={highlighted}
          positions={positions}
          profile={profile}
          camera={camera.camera}
          selectedId={focused ? state.selectedId : ''}
          selection={shownSelection}
          drop={null}
          dragSourceId={null}
          onNodePointerDown={noop}
          onEdit={noop}
          onFold={(id) => {
            store.select(id);
            store.dispatch({ type: 'toggle-fold', id });
            ref.current?.focus({ preventScroll: true });
          }}
        />
        {adjusting && <AdjustHud adjusting={adjusting} />}
        {helpOpen && (
          <ShortcutHelp
            groups={viewerHelpGroups(m, { expand: !!expand })}
            onClose={() => {
              setHelpOpen(false);
              ref.current?.focus({ preventScroll: true });
            }}
          />
        )}
      </section>
      {expand && (
        <button
          type="button"
          className="viewer-expand"
          aria-label={m.screen.enlarge}
          title={m.screen.enlarge}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={expand}
        >
          ⤢
        </button>
      )}
    </>
  );
}
