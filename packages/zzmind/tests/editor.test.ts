import { describe, expect, it } from 'vitest';
import { canMove } from '../src/core/commands';
import { findNode, flatten, type MindMapDocument } from '../src/core/document';
import { exportBranch, parseIndented } from '../src/core/text-format';
import { EditorStore } from '../src/editor/state';
import { handleMapKey } from '../src/editor/model/keyboard';
import {
  branchBounds,
  fitBranchCamera,
  fitCamera,
  fitOverview,
  followStructure,
  structureKey,
  preserveAnchor,
  zoomCamera,
} from '../src/camera/camera';
import { startDrag, updateDrag } from '../src/editor/model/drag-session';
import { layoutTree } from '../src/layout/antv-layout';
import { DEFAULT_LAYOUT, type PositionedNode } from '../src/layout/types';

const initial = (): MindMapDocument => ({
  root: parseIndented('root\n\tTodo\n\t\ttask\n\tKPT\n\t\tKeep'),
  sourceName: 'sample.txt',
});

describe('editor commands and history', () => {
  it('does not mutate previous snapshots and restores selection on undo/redo', () => {
    const store = new EditorStore(initial());
    store.select('2');
    const previous = store.getSnapshot();
    store.dispatch({ type: 'add-child', id: '2' });
    const added = store.getSnapshot().selectedId;
    expect(flatten(previous.document.root)).toHaveLength(5);
    expect(flatten(store.getSnapshot().document.root)).toHaveLength(6);
    store.undo();
    expect(store.getSnapshot().selectedId).toBe('2');
    store.redo();
    expect(store.getSnapshot().selectedId).toBe(added);
  });

  it('rejects root moves, cycles and same-parent drops without history', () => {
    const store = new EditorStore(initial());
    for (const [id, parentId] of [
      ['1', '2'],
      ['2', '3'],
      ['3', '2'],
      ['3', 'missing'],
    ]) {
      if (!id || !parentId) throw new Error('invalid fixture');
      expect(canMove(store.getSnapshot().document.root, id, parentId)).toBe(false);
      store.dispatch({ type: 'move', id, parentId });
    }
    expect(store.getSnapshot().canUndo).toBe(false);
  });

  it('moves into a folded branch and undoes in one step', () => {
    const store = new EditorStore(initial());
    store.dispatch({ type: 'toggle-fold', id: '4' });
    store.select('3');
    store.dispatch({ type: 'move', id: '3', parentId: '4' });
    expect(findNode(store.getSnapshot().document.root, '3')?.parent?.id).toBe('4');
    expect(findNode(store.getSnapshot().document.root, '4')?.node.fold).toBe(false);
    store.undo();
    expect(findNode(store.getSnapshot().document.root, '3')?.parent?.id).toBe('2');
    expect(findNode(store.getSnapshot().document.root, '4')?.node.fold).toBe(true);
  });

  it('duplicates subtrees with fresh IDs even after undo and import', () => {
    const store = new EditorStore(initial());
    store.dispatch({ type: 'duplicate', id: '2' });
    expect(flatten(store.getSnapshot().document.root)).toHaveLength(7);
    store.undo();
    store.importText({ name: 'other.txt', text: 'other\n\tchild' });
    store.undo();
    store.dispatch({ type: 'duplicate', id: '2' });
    const nodes = flatten(store.getSnapshot().document.root);
    expect(new Set(nodes.map((node) => node.id)).size).toBe(nodes.length);
    expect(store.getSnapshot().canRedo).toBe(false);
  });

  it('restores source name and tree on import undo; invalid input is atomic', () => {
    const store = new EditorStore(initial());
    store.importText({ name: 'other.txt', text: 'other' });
    expect(store.getSnapshot().document.sourceName).toBe('other.txt');
    store.undo();
    expect(store.getSnapshot().document.sourceName).toBe('sample.txt');
    const before = store.getSnapshot();
    expect(() => store.importText({ name: 'bad.txt', text: 'a\n\t\tb' })).toThrow();
    expect(store.getSnapshot()).toBe(before);
  });

  it('reorders and deletes while preserving root and valid selection', () => {
    const store = new EditorStore(initial());
    store.dispatch({ type: 'reorder', id: '4', offset: -1 });
    expect(store.getSnapshot().document.root.children.map((node) => node.id)).toEqual(['4', '2']);
    store.dispatch({ type: 'delete', id: '3' });
    expect(store.getSnapshot().selectedId).toBe('2');
    store.dispatch({ type: 'delete', id: '1' });
    expect(store.getSnapshot().document.root.id).toBe('1');
  });

  it('selects the sibling below after a delete, and the parent after the last one', () => {
    const store = new EditorStore({
      sourceName: 'sample.txt',
      root: {
        id: 'r',
        text: 'root',
        children: [
          { id: 'a', text: 'a', side: 'right', children: [] },
          { id: 'b', text: 'b', side: 'left', children: [] },
          { id: 'c', text: 'c', side: 'right', children: [] },
          {
            id: 'd',
            text: 'd',
            side: 'left',
            children: [
              { id: 'd1', text: 'd1', children: [] },
              { id: 'd2', text: 'd2', children: [] },
            ],
          },
        ],
      },
    });
    store.dispatch({ type: 'delete', id: 'a' });
    expect(store.getSnapshot().selectedId).toBe('c');
    store.dispatch({ type: 'delete', id: 'c' });
    expect(store.getSnapshot().selectedId).toBe('r');
    store.dispatch({ type: 'delete', id: 'd1' });
    expect(store.getSnapshot().selectedId).toBe('d2');
    store.dispatch({ type: 'delete', id: 'd2' });
    expect(store.getSnapshot().selectedId).toBe('d');
  });

  it('does not record selection-only changes or empty text', () => {
    const store = new EditorStore(initial()),
      before = store.getSnapshot();
    store.select('2');
    store.dispatch({ type: 'set-text', id: '2', text: ' ' });
    expect(store.getSnapshot().document).toBe(before.document);
    expect(store.getSnapshot().canUndo).toBe(false);
  });

  it('unsubscribes and isolates documents between mounts', () => {
    const a = new EditorStore(initial()),
      b = new EditorStore(initial());
    let calls = 0;
    const unsubscribe = a.subscribe(() => calls++);
    a.select('2');
    unsubscribe();
    a.select('3');
    expect(calls).toBe(1);
    expect(b.getSnapshot().selectedId).toBe('1');
  });

  it('copies hidden descendants and preserves explicit multiline text', () => {
    const tree = parseIndented('root\n\tchild');
    tree.fold = true;
    tree.text = 'root\ncontinued';
    expect(exportBranch(tree)).toBe('root\n\tcontinued\n\tchild');
    expect(exportBranch(tree, true)).toBe('- root\n  continued\n    - child');
  });

  it('ignores IME composition and moves to the child the arrow points at', () => {
    const store = new EditorStore(initial());
    const positions = new Map(
      layoutTree(store.getSnapshot().document.root, DEFAULT_LAYOUT, (t) => t.length * 8).nodes.map(
        (n) => [n.id, n],
      ),
    );
    let prevented = false;
    const event = {
      key: 'ArrowRight',
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      isComposing: true,
      preventDefault: () => {
        prevented = true;
      },
    };
    handleMapKey(
      event,
      store,
      () => {
        throw new Error('unexpected action');
      },
      positions,
    );
    expect(store.getSnapshot().selectedId).toBe('1');
    expect(prevented).toBe(false);
    handleMapKey({ ...event, isComposing: false }, store, () => {}, positions);
    expect(store.getSnapshot().selectedId).toBe('2');
    expect(prevented).toBe(true);
  });
});

it('camera zoom keeps the world point under the cursor and anchor correction keeps selection stable', () => {
  const camera = { x: 20, y: 30, scale: 0.5 },
    point = { x: 200, y: 150 };
  const zoomed = zoomCamera(camera, 2, point);
  expect((point.x - zoomed.x) / zoomed.scale).toBe((point.x - camera.x) / camera.scale);
  const node: PositionedNode = {
    id: '1',
    side: 'right',
    depth: 0,
    lines: ['x'],
    fontSize: 16,
    lineHeight: 19,
    x: 10,
    y: 20,
    width: 100,
    height: 30,
  };
  const moved = { ...node, x: 50, y: 60 };
  const corrected = preserveAnchor(camera, node, moved);
  expect(corrected.x + moved.x * corrected.scale).toBe(camera.x + node.x * camera.scale);
  expect(fitCamera(node, { width: 800, height: 600 }).scale).toBeGreaterThan(0);
});

it('parent-change drag starts only after its movement threshold', () => {
  const drag = startDrag('1', 1, 10, 10);
  expect(updateDrag(drag, 12, 12).moved).toBe(false);
  expect(updateDrag(drag, 20, 20).moved).toBe(true);
});

it('fits a branch from Z and ignores Z with Ctrl (undo) or Alt', () => {
  const store = new EditorStore({ root: parseIndented('r\n\ta'), sourceName: 't' });
  const actions: string[] = [];
  const key = (key: string, modifiers: Partial<Record<'ctrlKey' | 'altKey', boolean>> = {}) =>
    handleMapKey(
      {
        key,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        isComposing: false,
        preventDefault() {},
        ...modifiers,
      },
      store,
      (name) => actions.push(name),
      new Map(),
    );
  key('z');
  key('Z');
  key('z', { ctrlKey: true });
  key('z', { altKey: true });
  expect(actions).toEqual(['fit-branch', 'fit-branch', 'undo']);
});

it('bounds a branch through its laid-out descendants only', () => {
  const box = (id: string, x: number, y: number, parentId?: string): PositionedNode => ({
    id,
    x,
    y,
    width: 10,
    height: 10,
    depth: 0,
    side: 'right',
    lines: [id],
    fontSize: 16,
    lineHeight: 19,
    ...(parentId ? { parentId } : {}),
  });
  const nodes = [
    box('r', 0, 0),
    box('a', 20, -30, 'r'),
    box('b', 40, 50, 'a'),
    box('c', 20, 90, 'r'),
  ];
  expect(branchBounds(nodes, 'a')).toEqual({ x: 20, y: -30, width: 30, height: 90 });
  expect(branchBounds(nodes, 'missing')).toBeNull();
});

describe('fit limits by text size', () => {
  const box = (
    id: string,
    parentId: string | undefined,
    x: number,
    y: number,
    side: 'left' | 'right' = 'right',
  ): PositionedNode => ({
    id,
    ...(parentId ? { parentId } : {}),
    lines: ['x'],
    depth: parentId ? 1 : 0,
    side,
    fontSize: 16,
    lineHeight: 19,
    x,
    y,
    width: 100,
    height: 20,
  });
  const view = { width: 800, height: 600 };

  it('does not zoom a small branch or map past 100% when it is fitted', () => {
    const nodes = [box('a', undefined, 0, 0)];
    expect(fitCamera(nodes[0]!, view).scale).toBe(2);
    expect(fitOverview(nodes, nodes[0]!, view).scale).toBe(1);
    expect(fitBranchCamera(nodes, 'a', view)?.scale).toBe(1);
  });

  it('still keeps body text at 20px or less when text is set above 20px', () => {
    const nodes = [{ ...box('a', undefined, 0, 0), fontSize: 32 }];
    expect(fitOverview(nodes, nodes[0]!, view).scale).toBe(20 / 32);
  });

  it('enlarges text set below 12px past 100% on Z so it stays readable', () => {
    const nodes = [{ ...box('a', undefined, 0, 0), fontSize: 10 }];
    expect(fitBranchCamera(nodes, 'a', view)?.scale).toBe(12 / 10);
    expect(fitOverview(nodes, nodes[0]!, view).scale).toBe(1);
  });

  it('keeps a large branch readable at 12px and centers it on the selected node', () => {
    const nodes = [
      box('a', undefined, 0, 0),
      ...Array.from({ length: 200 }, (_, i) => box(`c${i}`, 'a', 200, i * 30 - 3000)),
    ];
    const camera = fitBranchCamera(nodes, 'a', view)!;
    expect(camera.scale).toBe(12 / 16);
    // It fits across, so it stays centered horizontally.
    expect(camera.x + 150 * camera.scale).toBe(view.width / 2);
    // Too tall to fit: the head (in the middle of its children) is at the vertical center of
    // the area above the info band (24px margin on top, 40px at the bottom).
    expect(camera.y + 10 * camera.scale).toBe(24 + (view.height - 24 - 40) / 2);
    // The overview still shows everything.
    const all = fitOverview(nodes, branchBounds(nodes, 'a')!, view);
    expect(all.scale).toBeLessThan(12 / 16);
  });

  it('keeps the right edge of a left-side branch that overflows', () => {
    const nodes = [
      { ...box('a', 'r', -1000, 0, 'left'), depth: 1 },
      ...Array.from({ length: 60 }, (_, i) => ({
        ...box(`c${i}`, 'a', -1100 - i * 120, 0, 'left'),
        depth: 2,
      })),
    ];
    const camera = fitBranchCamera(nodes, 'a', view)!;
    expect(camera.scale).toBe(12 / 16);
    expect(camera.x + (-1000 + 100) * camera.scale).toBe(view.width - 24);
  });

  it('keeps a fitted branch above the info band at the bottom of the viewport', () => {
    // Height decides the scale: 20 rows of 30px stay above the band's 40px bottom margin.
    const nodes = [
      box('a', undefined, 0, 285),
      ...Array.from({ length: 20 }, (_, i) => box(`c${i}`, 'a', 200, i * 30)),
    ];
    const camera = fitBranchCamera(nodes, 'a', view)!;
    const bounds = branchBounds(nodes, 'a')!;
    expect(camera.y + bounds.y * camera.scale).toBeCloseTo(24);
    expect(camera.y + (bounds.y + bounds.height) * camera.scale).toBeCloseTo(view.height - 40);
  });
});

describe('following added nodes', () => {
  const view = { width: 800, height: 600 };
  const camera = { x: 100, y: 100, scale: 1 };
  const before = { x: 0, y: 0, width: 300, height: 200 };

  it('centers a map that was in view and still fits, keeping the zoom', () => {
    const after = { x: 0, y: 0, width: 300, height: 260 };
    const next = followStructure(camera, before, after, view)!;
    expect(next.scale).toBe(1);
    expect(next.x + 150).toBe(400);
    // Vertically, the middle of the area above the info band.
    expect(next.y + 130).toBe(24 + (600 - 24 - 40) / 2);
  });

  it('leaves the camera alone when part of the map was out of view', () => {
    const panned = { ...camera, y: 450 };
    expect(followStructure(panned, before, before, view)).toBeNull();
  });

  it('leaves the camera alone when the map no longer fits at this zoom', () => {
    const tall = { x: 0, y: 0, width: 300, height: 560 };
    expect(followStructure(camera, before, tall, view)).toBeNull();
    expect(followStructure({ ...camera, scale: 0.5 }, before, tall, view)?.scale).toBe(0.5);
  });

  it('keys structure by parent links, ignoring text and folds', () => {
    const doc = parseIndented(['root', '\ta', '\t\tb', '\tc'].join('\n'));
    const key = structureKey(doc);
    const a = doc.children[0]!;
    expect(
      structureKey({ ...doc, children: [{ ...a, text: 'x', fold: true }, doc.children[1]!] }),
    ).toBe(key);
    expect(structureKey({ ...doc, children: [a] })).not.toBe(key);
  });
});
