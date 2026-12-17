import type { NodeId } from '../core/document';
import type { PositionedNode } from '../layout/types';
import type { Camera } from './camera';

/**
 * How a fit (Z / Shift+Z) is taken back: fits stack up; Esc and Ctrl+Z both take them back,
 * Ctrl+Z in time order with the document history (a fit made after the latest edit comes back
 * first). Redo stays document only, and a fit never clears it.
 */
/** The view a fit replaced. */
export interface ViewEntry {
  camera: Camera;
  /** It was the overview: going back fits the whole map again, as it now stands. */
  overview: boolean;
  selectedId: NodeId;
  /** Where the selected node was, to follow it if the map has relaid out since. */
  anchor?: { x: number; y: number };
  /** Document history depth when it was saved, to order it against document undo. */
  depth: number;
}

const LIMIT = 100;

export class ViewHistory {
  private entries: ViewEntry[] = [];

  get size(): number {
    return this.entries.length;
  }

  push(entry: ViewEntry): void {
    this.entries = [...this.entries, entry].slice(-LIMIT);
  }

  /** The latest entry (Esc), or only one saved at `depth`, i.e. after the latest edit (Ctrl+Z). */
  pop(depth?: number): ViewEntry | undefined {
    const top = this.entries.at(-1);
    if (!top || (depth !== undefined && top.depth !== depth)) return undefined;
    this.entries = this.entries.slice(0, -1);
    return top;
  }

  clear(): void {
    this.entries = [];
  }
}

/** The saved camera, shifted so the saved selection sits where it was on screen. */
export function restoredCamera(entry: ViewEntry, now: PositionedNode | undefined): Camera {
  const { camera, anchor } = entry;
  if (!anchor || !now) return camera;
  return {
    ...camera,
    x: camera.x + (anchor.x - now.x) * camera.scale,
    y: camera.y + (anchor.y - now.y) * camera.scale,
  };
}
