import type { Rect } from '../layout/types';
import type { Camera, Size } from './camera';

/** Width (on-screen px) of the band along each viewport edge where a drag pans the map. */
export const EDGE_BAND_PX = 48;
/** The band never takes more than this share of the shorter viewport side. */
const EDGE_BAND_SHARE = 0.1;
/** Camera speed (on-screen px per second) at the edge and beyond it. */
export const MAX_PAN_SPEED = 1000;
/** Longest frame step (s), so a stalled frame does not jump the map. */
const MAX_STEP = 0.05;

/**
 * Camera velocity (px/s) for a drag pointer at `point`, relative to the viewport's top left.
 * Zero away from the edges; in the band it rises with the square of the depth, so the pan
 * starts slowly and nodes near the edge stay reachable. Past the edge it stays at the maximum.
 * Near the right edge the camera moves left (negative x) to bring what is right into view.
 */
export function edgePanVelocity(point: { x: number; y: number }, size: Size) {
  const band = edgeBand(size);
  const axis = (at: number, length: number) => {
    if (band <= 0) return 0;
    const depth = (offset: number) => Math.min(1, (band - offset) / band) ** 2 * MAX_PAN_SPEED;
    if (at < band) return depth(at);
    if (at > length - band) return -depth(length - at);
    return 0;
  };
  return { x: axis(point.x, size.width), y: axis(point.y, size.height) };
}

/** Width (on-screen px) of the edge band in a viewport of `size`. */
function edgeBand(size: Size): number {
  return Math.min(EDGE_BAND_PX, Math.min(size.width, size.height) * EDGE_BAND_SHARE);
}

/**
 * Camera after an auto-pan step, kept within the map: a step toward an edge stops once that
 * edge of `bounds` is an edge band inside the viewport, so the outermost nodes sit clear of the
 * band and can be dropped on. A step never pulls the map back if it is already past that point
 * (e.g. a map smaller than the view, or a manual pan away from it): it only stops moving.
 */
export function clampPanStep(
  camera: Camera,
  dx: number,
  dy: number,
  bounds: Rect,
  size: Size,
): Camera {
  const margin = edgeBand(size);
  const axis = (at: number, step: number, start: number, length: number, view: number) => {
    const next = at + step;
    // Screen position of the bounds' near (start) and far (end) edge.
    if (step > 0) return Math.min(next, Math.max(at, margin - start * camera.scale));
    if (step < 0)
      return Math.max(next, Math.min(at, view - margin - (start + length) * camera.scale));
    return at;
  };
  return {
    ...camera,
    x: axis(camera.x, dx, bounds.x, bounds.width, size.width),
    y: axis(camera.y, dy, bounds.y, bounds.height, size.height),
  };
}

interface Frames {
  request: (callback: (time: number) => void) => number;
  cancel: (handle: number) => void;
}

/**
 * Frame loop of the drag auto-pan. Each frame asks `velocity` for the current speed and hands
 * `pan` the step for the time since the previous frame. `stop` must be called when the drag
 * ends; starting twice keeps one loop.
 */
export class AutoPanLoop {
  private handle: number | null = null;
  private last: number | null = null;

  constructor(
    private readonly velocity: () => { x: number; y: number },
    private readonly pan: (dx: number, dy: number) => void,
    private readonly frames: Frames = {
      request: (callback) => window.requestAnimationFrame(callback),
      cancel: (handle) => window.cancelAnimationFrame(handle),
    },
  ) {}

  get running(): boolean {
    return this.handle !== null;
  }

  start(): void {
    if (this.handle !== null) return;
    this.last = null;
    this.handle = this.frames.request(this.frame);
  }

  stop(): void {
    if (this.handle !== null) this.frames.cancel(this.handle);
    this.handle = null;
    this.last = null;
  }

  private readonly frame = (time: number) => {
    const step = this.last === null ? 0 : Math.min(MAX_STEP, (time - this.last) / 1000);
    this.last = time;
    const { x, y } = this.velocity();
    if (step > 0 && (x || y)) this.pan(x * step, y * step);
    this.handle = this.frames.request(this.frame);
  };
}
