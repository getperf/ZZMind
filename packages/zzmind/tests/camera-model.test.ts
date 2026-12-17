import { describe, expect, it, vi } from 'vitest';
import type { MindMapNode } from '../src/core/document';
import { parseIndented } from '../src/core/text-format';
import {
  fitBranchCamera,
  fitOverview,
  nextBranchFitStep,
  structureKey,
  type Camera,
} from '../src/camera/camera';
import { CameraModel, type MapFrame } from '../src/camera/camera-model';
import { layoutTree } from '../src/layout/antv-layout';
import { DEFAULT_LAYOUT, type LayoutOptions } from '../src/layout/types';

// The camera's rules without React or the DOM.
const size = { width: 900, height: 600 };
const measure = (text: string) => text.length * 16;
const tree = () =>
  parseIndented(
    `root\n\tbranch\n${Array.from({ length: 20 }, (_, i) => `\t\tchild ${i}`).join('\n')}\n\tother`,
  );

/** A frame for `root` laid out with `options`; ids come from parseIndented's numbering. */
function frame(
  root: MindMapNode,
  options: LayoutOptions,
  changes: Partial<Omit<MapFrame, 'layout' | 'positions' | 'options' | 'structure'>> = {},
): MapFrame {
  const layout = layoutTree(root, options, measure);
  return {
    layout,
    positions: new Map(layout.nodes.map((node) => [node.id, node])),
    options,
    revision: 0,
    fit: false,
    anchorId: root.id,
    selectedId: root.id,
    editingId: undefined,
    structure: structureKey(root),
    ...changes,
  };
}
const onScreen = (camera: Camera, node: { x: number; y: number }) => ({
  x: camera.x + node.x * camera.scale,
  y: camera.y + node.y * camera.scale,
});
const wider = (options: LayoutOptions): LayoutOptions => ({ ...options, vgap: options.vgap * 3 });

describe('the camera model', () => {
  it('starts in the overview and fits it again when a step relays out the map', () => {
    const model = new CameraModel();
    const root = tree();
    const first = frame(root, DEFAULT_LAYOUT);
    model.relayout(first, size);
    expect(model.inOverview).toBe(true);
    expect(model.camera).toEqual(fitOverview(first.layout.nodes, first.layout.bounds, size));
    const stepped = frame(root, wider(DEFAULT_LAYOUT));
    model.relayout(stepped, size);
    expect(model.camera).toEqual(fitOverview(stepped.layout.nodes, stepped.layout.bounds, size));
  });

  it('out of the overview keeps the zoom and the selected node in place on a step', () => {
    const model = new CameraModel();
    const root = tree();
    const branch = root.children[0]!.id;
    model.relayout(frame(root, DEFAULT_LAYOUT, { selectedId: branch }), size);
    model.zoomAt(2, { x: 450, y: 300 });
    expect(model.inOverview).toBe(false);
    const before = model.camera;
    const beforeAt = onScreen(before, frame(root, DEFAULT_LAYOUT).positions.get(branch)!);
    const stepped = frame(root, wider(DEFAULT_LAYOUT), { selectedId: branch });
    model.relayout(stepped, size);
    expect(model.camera.scale).toBe(before.scale);
    const afterAt = onScreen(model.camera, stepped.positions.get(branch)!);
    expect(afterAt.x).toBeCloseTo(beforeAt.x);
    expect(afterAt.y).toBeCloseTo(beforeAt.y);
  });

  it('fits the branch again on a step right after Z, and not once the view moved', () => {
    const model = new CameraModel();
    const root = tree();
    const branch = root.children[0]!.id;
    model.relayout(frame(root, DEFAULT_LAYOUT, { selectedId: branch }), size);
    model.fitBranch(size, 0);
    const stepped = frame(root, wider(DEFAULT_LAYOUT), { selectedId: branch });
    model.relayout(stepped, size);
    expect(model.camera).toEqual(fitBranchCamera(stepped.layout.nodes, branch, size));
    model.pan(model.camera, 10, 0);
    const scale = model.camera.scale;
    model.relayout(frame(root, DEFAULT_LAYOUT, { selectedId: branch }), size);
    expect(model.camera.scale).toBe(scale);
  });

  it('takes fits back in order, and with a depth only those after the latest edit', () => {
    const model = new CameraModel();
    const root = tree();
    const branch = root.children[0]!.id;
    model.relayout(frame(root, DEFAULT_LAYOUT), size);
    model.zoomAt(2, { x: 0, y: 0 });
    const zoomed = model.camera;
    model.selected(branch, size);
    const revealed = model.camera;
    model.fitBranch(size, 1);
    // An edit made after the fit (depth 2) comes back before it.
    expect(model.restoreView(size, 2)).toBeNull();
    expect(model.restoreView(size, 1)).toBe(branch);
    expect(model.camera).toEqual(revealed);
    expect(model.restoreView(size)).toBeNull();
    expect(zoomed.scale).toBe(revealed.scale);
  });

  it('a new document with fit drops the views and fits the overview', () => {
    const model = new CameraModel();
    const root = tree();
    model.relayout(frame(root, DEFAULT_LAYOUT), size);
    model.zoomAt(2, { x: 0, y: 0 });
    model.fit(size, 0);
    model.zoomAt(2, { x: 0, y: 0 });
    const other = parseIndented('another\n\tmap');
    const loaded = frame(other, DEFAULT_LAYOUT, { revision: 1, fit: true });
    model.relayout(loaded, size);
    expect(model.inOverview).toBe(true);
    expect(model.camera).toEqual(fitOverview(loaded.layout.nodes, loaded.layout.bounds, size));
    expect(model.restoreView(size)).toBeNull();
  });

  it('refits the overview on a resize, and otherwise keeps the center', () => {
    const model = new CameraModel();
    const root = tree();
    const first = frame(root, DEFAULT_LAYOUT);
    model.relayout(first, size);
    const bigger = { width: 1200, height: 800 };
    model.resized(size, bigger);
    expect(model.camera).toEqual(fitOverview(first.layout.nodes, first.layout.bounds, bigger));
    model.zoomAt(2, { x: 0, y: 0 });
    const before = model.camera;
    model.resized(bigger, size);
    expect(model.camera).toEqual({ ...before, x: before.x - 150, y: before.y - 100 });
  });

  it('keeps the node typed into still while its text grows, and brings it into view', () => {
    const model = new CameraModel();
    const root = tree();
    const other = root.children[1]!;
    model.relayout(frame(root, DEFAULT_LAYOUT, { selectedId: other.id }), size);
    model.zoomAt(1.5, { x: 450, y: 300 });
    model.editing(other.id, size);
    const typing = frame(root, DEFAULT_LAYOUT, { selectedId: other.id, editingId: other.id });
    model.relayout(typing, size);
    // The edge a node hangs from: a left-side node grows leftward from its right edge.
    const edge = (f: MapFrame) => {
      const node = f.positions.get(other.id)!;
      return onScreen(model.camera, {
        x: node.side === 'left' ? node.x + node.width : node.x,
        y: node.y,
      });
    };
    const at = edge(typing);
    // A few more characters: the node grows from the edge it hangs from and holds still.
    other.text = 'other!!';
    const longer = frame(root, DEFAULT_LAYOUT, { selectedId: other.id, editingId: other.id });
    model.relayout(longer, size);
    const held = edge(longer);
    expect(held.x).toBeCloseTo(at.x);
    expect(held.y).toBeCloseTo(at.y);
    // Grown past the view: the camera pans just enough to keep it in.
    other.text = 'a much longer text that grows the node while it is typed '.repeat(4);
    const grown = frame(root, DEFAULT_LAYOUT, { selectedId: other.id, editingId: other.id });
    model.relayout(grown, size);
    const node = grown.positions.get(other.id)!;
    const after = onScreen(model.camera, node);
    expect(after.x).toBeGreaterThanOrEqual(0);
    expect(after.y).toBeGreaterThanOrEqual(0);
    expect(after.y + node.height * model.camera.scale).toBeLessThanOrEqual(size.height);
  });

  it('tells its listeners each change, and the auto-pan stays in the map', () => {
    const model = new CameraModel();
    const listener = vi.fn();
    const off = model.subscribe(listener);
    const root = tree();
    model.relayout(frame(root, DEFAULT_LAYOUT), size);
    expect(listener).toHaveBeenCalledTimes(1);
    model.zoomAt(4, { x: 0, y: 0 });
    for (let i = 0; i < 1000; i++) model.panBy(-100, 0, size);
    const stopped = model.camera;
    model.panBy(-100, 0, size);
    expect(model.camera).toEqual(stopped);
    off();
    model.zoomAt(2, { x: 0, y: 0 });
    expect(listener.mock.calls.length).toBeGreaterThan(2);
    const calls = listener.mock.calls.length;
    model.zoomAt(2, { x: 0, y: 0 });
    expect(listener).toHaveBeenCalledTimes(calls);
  });
});

describe('Z again zooms out by steps', () => {
  // 60 children: at 12px or 8px the branch is taller than the view.
  const big = () =>
    parseIndented(
      `root\n\tbranch\n${Array.from({ length: 60 }, (_, i) => `\t\tchild ${i}`).join('\n')}\n\tother\n\t\tmore\n\t\tleaves`,
    );

  it('goes from readable text to small text to the whole map, then starts over', () => {
    const model = new CameraModel();
    const root = big();
    const branch = root.children[0]!.id;
    const shown = frame(root, DEFAULT_LAYOUT, { selectedId: branch });
    model.relayout(shown, size);
    model.selected(branch, size);
    const steps: Camera[] = [];
    for (let press = 0; press < 4; press++) {
      model.fitBranch(size, 0);
      steps.push(model.camera);
    }
    const [first, second, third, fourth] = steps as [Camera, Camera, Camera, Camera];
    expect(first).toEqual(fitBranchCamera(shown.layout.nodes, branch, size, 12));
    expect(second).toEqual(fitBranchCamera(shown.layout.nodes, branch, size, 8));
    expect(second.scale).toBeLessThan(first.scale);
    expect(third).toEqual(fitOverview(shown.layout.nodes, shown.layout.bounds, size));
    expect(third.scale).toBeLessThan(second.scale);
    expect(fourth).toEqual(first);
    // Each step was saved: Esc comes back one step at a time, the selection kept.
    expect(model.restoreView(size)).toBe(branch);
    expect(model.camera).toEqual(third);
    expect(model.restoreView(size)).toBe(branch);
    expect(model.camera).toEqual(second);
  });

  it('is the whole map at the last step, so a resize fits the whole map again', () => {
    const model = new CameraModel();
    const root = big();
    const branch = root.children[0]!.id;
    const shown = frame(root, DEFAULT_LAYOUT, { selectedId: branch });
    model.relayout(shown, size);
    for (let press = 0; press < 3; press++) model.fitBranch(size, 0);
    expect(model.inOverview).toBe(true);
    const larger = { width: 1200, height: 800 };
    model.resized(size, larger);
    expect(model.camera).toEqual(fitOverview(shown.layout.nodes, shown.layout.bounds, larger));
  });

  it('starts over after a pan, and skips steps that show no more', () => {
    const model = new CameraModel();
    const root = big();
    const branch = root.children[0]!.id;
    const shown = frame(root, DEFAULT_LAYOUT, { selectedId: branch });
    model.relayout(shown, size);
    model.fitBranch(size, 0);
    const first = model.camera;
    model.pan(model.camera, 5, 0);
    model.fitBranch(size, 0);
    expect(model.camera).toEqual(first);
    // A small branch fits readably at once: the next Z is the whole map.
    const other = root.children[1]!.id;
    model.selected(other, size);
    model.fitBranch(size, 0);
    expect(model.inOverview).toBe(false);
    model.fitBranch(size, 0);
    expect(model.camera).toEqual(fitOverview(shown.layout.nodes, shown.layout.bounds, size));
  });

  it('chooses the next step from what each one shows', () => {
    const at = (scale: number): Camera => ({ x: 0, y: 0, scale });
    const cameras = [at(1), at(0.6), at(0.3)];
    expect(nextBranchFitStep(null, (step) => cameras[step]!)).toBe(0);
    expect(nextBranchFitStep(0, (step) => cameras[step]!)).toBe(1);
    expect(nextBranchFitStep(2, (step) => cameras[step]!)).toBe(0);
    // The 8px step shows no more than the first (a branch that fits): skipped.
    const fits = [at(1), at(1), at(0.3)];
    expect(nextBranchFitStep(0, (step) => fits[step]!)).toBe(2);
    // Nothing shows more than the first (the root's branch fits at 12px): Z stays there.
    expect(nextBranchFitStep(0, () => at(1))).toBe(0);
  });
});
