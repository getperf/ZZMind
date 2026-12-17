import type { NodeId } from '../core/document';
import type { LayoutOptions, LayoutResult, PositionedNode } from '../layout/types';
import { clampPanStep } from './auto-pan';
import {
  branchFitStepCamera,
  fitOverview,
  nextBranchFitStep,
  type BranchFitStep,
  followStructure,
  INITIAL_CAMERA,
  preserveAnchor,
  revealNode,
  showNode,
  zoomCamera,
  type Camera,
  type Size,
} from './camera';
import { restoredCamera, ViewHistory } from './view-history';

/** What the camera sees of the map at one render: the layout and why it may have changed. */
export interface MapFrame {
  layout: LayoutResult;
  positions: ReadonlyMap<NodeId, PositionedNode>;
  /** The gaps and wrap width (and profile) the layout was made with. */
  options: LayoutOptions;
  /** The document's layout change: a new revision with `fit` asks for the overview. */
  revision: number;
  fit: boolean;
  /** The node an edit is about, held in place when the map relays out. */
  anchorId: NodeId;
  selectedId: NodeId;
  /** The node typed into inline: it stays in place while its text relayouts, and in view. */
  editingId: NodeId | undefined;
  /** Nodes and their order (`structureKey`): changes when nodes are added, removed or moved. */
  structure: string;
}

/**
 * The camera of a map view, without React or the DOM: where it looks and how
 * it follows the map. Fits remember the view they replace, so Esc and Ctrl+Z take them back;
 * while the overview is shown, a relayout or resize fits again; right after Z (a branch fit), a
 * gap or wrap step fits that branch again; otherwise the anchor node holds its place on screen.
 * Any pan or zoom leaves the overview and the branch fit. Listeners hear every camera change.
 */
export class CameraModel {
  private current: Camera = INITIAL_CAMERA;
  /** Set by the overview and cleared by any other camera move. */
  private overview = true;
  /** The node Z last fitted, while the view has not moved since. */
  private fittedBranch: NodeId | null = null;
  /** Which step of Z that fit was (`BranchFitStep`): Z again goes on from it. */
  private fitStep: BranchFitStep = 0;
  /** Views fit commands replaced; loading another document drops them. */
  private readonly views = new ViewHistory();
  private frame: MapFrame | null = null;
  /** The selection now: it changes between relayouts too (`selected`). */
  private selection: NodeId | undefined;
  private startedEdit: NodeId | undefined;
  private revealedSelection: NodeId | undefined;
  private readonly listeners = new Set<() => void>();

  get camera(): Camera {
    return this.current;
  }

  /** The overview is shown (the whole map, refitted as it changes). */
  get inOverview(): boolean {
    return this.overview;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getCamera = (): Camera => this.current;

  /** A new layout, or the same one again. The first frame fits the overview. */
  relayout(next: MapFrame, size: Size): void {
    const old = this.frame;
    this.frame = next;
    this.selection = next.selectedId;
    if (old === null) {
      this.revealedSelection = next.selectedId;
      this.startedEdit = next.editingId;
    }
    const fit =
      !old ||
      (old.revision !== next.revision && next.fit) ||
      (old.options !== next.options && this.overview);
    if (fit) {
      this.overview = true;
      this.fittedBranch = null;
      this.views.clear();
      this.set(fitOverview(next.layout.nodes, next.layout.bounds, size));
      return;
    }
    if (old.layout === next.layout) return;
    this.overview = false;
    // A gap or wrap step right after a branch fit (Z) fits the branch again, as long as the view
    // has not moved since Z (no pan, zoom, other fit or selection change).
    const refit =
      old.options !== next.options && !next.editingId && this.fittedBranch === next.selectedId
        ? branchFitStepCamera(
            this.fitStep,
            next.layout.nodes,
            next.layout.bounds,
            next.selectedId,
            size,
          )
        : null;
    if (refit) {
      this.set(refit);
      return;
    }
    this.fittedBranch = null;
    // While typing (and on commit or cancel) the edited node holds still; a node just added is
    // not in the old layout, so the usual anchor applies then.
    const fallback = old.options !== next.options ? next.selectedId : next.anchorId;
    const anchorId =
      [next.editingId, old.editingId].find(
        (id) =>
          id !== undefined &&
          next.positions.has(id) &&
          old.layout.nodes.some((node) => node.id === id),
      ) ?? fallback;
    const before = old.layout.nodes.find((node) => node.id === anchorId);
    const after = next.positions.get(anchorId);
    // Nodes added, removed or moved (not text or folds): a map still in view stays centered.
    const restructured = old.structure !== next.structure && old.options === next.options;
    const followed = restructured
      ? followStructure(this.current, old.layout.bounds, next.layout.bounds, size)
      : null;
    if (followed) {
      this.set(followed);
      return;
    }
    const kept = preserveAnchor(this.current, before, after);
    this.set(next.editingId ? revealNode(kept, next.positions.get(next.editingId), size) : kept);
  }

  /** Starting an inline edit keeps the zoom; it only pans when the node is out of view. */
  editing(editingId: NodeId | undefined, size: Size): void {
    if (editingId && this.startedEdit !== editingId) {
      const next = revealNode(this.current, this.frame?.positions.get(editingId), size);
      if (next.x !== this.current.x || next.y !== this.current.y) this.leaveFits();
      this.set(next);
    }
    this.startedEdit = editingId;
  }

  /** A new selection is brought into view; the branch fit ends with it. */
  selected(selectedId: NodeId, size: Size): void {
    this.selection = selectedId;
    if (this.revealedSelection === selectedId) return;
    this.revealedSelection = selectedId;
    this.fittedBranch = null;
    const next = revealNode(this.current, this.frame?.positions.get(selectedId), size);
    if (next.x !== this.current.x || next.y !== this.current.y) this.overview = false;
    this.set(next);
  }

  /** The view grew or shrank: the overview fits again, any other view keeps its center. */
  resized(previous: Size, next: Size): void {
    const dx = (next.width - previous.width) / 2;
    const dy = (next.height - previous.height) / 2;
    if (!dx && !dy) return;
    if (this.overview && this.frame)
      this.set(fitOverview(this.frame.layout.nodes, this.frame.layout.bounds, next));
    else this.set({ ...this.current, x: this.current.x + dx, y: this.current.y + dy });
  }

  /** The whole map (Shift+Z). `depth`: the document history depth, to order Ctrl+Z. */
  fit(size: Size, depth: number): void {
    if (!this.frame) return;
    this.remember(depth);
    this.overview = true;
    this.fittedBranch = null;
    this.set(fitOverview(this.frame.layout.nodes, this.frame.layout.bounds, size));
  }

  /**
   * The selected node and its visible descendants (Z). Z again, with nothing in between, zooms
   * out a step: smaller text, then the whole map, then back to the first (`BranchFitStep`). Each
   * step is saved, so Esc comes back in one step at a time. The selection stays, even on the
   * whole map, so Z goes on from it.
   */
  fitBranch(size: Size, depth: number): void {
    const selectedId = this.selection;
    const frame = this.frame;
    if (!frame || selectedId === undefined) return;
    const cameraOf = (step: BranchFitStep) =>
      branchFitStepCamera(step, frame.layout.nodes, frame.layout.bounds, selectedId, size);
    const step = nextBranchFitStep(
      this.fittedBranch === selectedId ? this.fitStep : null,
      cameraOf,
    );
    const next = step === null ? null : cameraOf(step);
    if (step === null || !next) return;
    this.remember(depth);
    // The last step is the overview: a relayout or resize fits the whole map again.
    this.overview = step === 2;
    this.fittedBranch = selectedId;
    this.fitStep = step;
    this.set(next);
  }

  /**
   * Back to the view before the latest fit (Esc), or with `depth` (Ctrl+Z) only a fit saved
   * after the latest edit. Returns the selection of that view, or null with nothing to go back to.
   */
  restoreView(size: Size, depth?: number): NodeId | null {
    const saved = this.views.pop(depth);
    if (!saved || !this.frame) return null;
    this.overview = saved.overview;
    this.fittedBranch = null;
    this.set(
      saved.overview
        ? fitOverview(this.frame.layout.nodes, this.frame.layout.bounds, size)
        : restoredCamera(saved, this.frame.positions.get(saved.selectedId)),
    );
    return saved.selectedId;
  }

  /**
   * Save the view as a fit does, so Esc takes it back: a search saves the view it started
   * from. `depth`: the document history depth, to order Ctrl+Z.
   */
  markView(depth: number): void {
    this.remember(depth);
  }

  /**
   * Show a node found by search: in view, and readable (see `showNode`). Fits end with it, as
   * with any camera move of the user's.
   */
  showNode(id: NodeId, size: Size, minScale: number, targetScale: number): void {
    const next = showNode(this.current, this.frame?.positions.get(id), size, minScale, targetScale);
    if (next === this.current) return;
    this.leaveFits();
    // The selection that brought it here is already shown: `selected` need not pan again.
    this.revealedSelection = id;
    this.set(next);
  }

  /** Zoom by `factor` (or a factor of the current camera) about a point of the view. */
  zoomAt(factor: number | ((current: Camera) => number), point: { x: number; y: number }): void {
    this.leaveFits();
    const by = typeof factor === 'number' ? factor : factor(this.current);
    this.set(zoomCamera(this.current, by, point));
  }

  /** A pan gesture: the camera it started from, offset. */
  pan(start: Camera, dx: number, dy: number): void {
    if (dx || dy) this.leaveFits();
    this.set({ ...start, x: start.x + dx, y: start.y + dy });
  }

  /** Offsets the current camera within the map's bounds (the drag auto-pan, between renders). */
  panBy(dx: number, dy: number, size: Size): void {
    if ((!dx && !dy) || !this.frame) return;
    this.leaveFits();
    this.set(clampPanStep(this.current, dx, dy, this.frame.layout.bounds, size));
  }

  /** The selection's view before a fit, for Esc and Ctrl+Z. */
  private remember(depth: number): void {
    const selectedId = this.selection;
    if (!this.frame || selectedId === undefined) return;
    const anchor = this.frame.positions.get(selectedId);
    this.views.push({
      camera: this.current,
      overview: this.overview,
      selectedId,
      ...(anchor ? { anchor: { x: anchor.x, y: anchor.y } } : {}),
      depth,
    });
  }

  private leaveFits(): void {
    this.overview = false;
    this.fittedBranch = null;
  }

  private set(next: Camera): void {
    if (next === this.current) return;
    this.current = next;
    for (const listener of this.listeners) listener();
  }
}
