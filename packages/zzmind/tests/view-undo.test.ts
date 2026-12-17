// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseIndented } from '../src/core/text-format';
import { restoredCamera, ViewHistory, type ViewEntry } from '../src/camera/view-history';
import { mountMindMap } from '../src/editor/mount';

const entry = (depth: number, x = 0): ViewEntry => ({
  camera: { x, y: 0, scale: 2 },
  overview: false,
  selectedId: 'a',
  anchor: { x: 10, y: 20 },
  depth,
});

describe('view history', () => {
  it('keeps a stack for Esc and Ctrl+Z', () => {
    const stack = new ViewHistory();
    stack.push(entry(0, 1));
    stack.push(entry(1, 2));
    // An edit after the latest fit (depth 2) comes back first: no view entry at that depth.
    expect(stack.pop(2)).toBeUndefined();
    expect(stack.pop(1)?.camera.x).toBe(2);
    expect(stack.pop(1)).toBeUndefined();
    expect(stack.pop(0)?.camera.x).toBe(1);
    expect(stack.size).toBe(0);
  });

  it('follows the saved selection when the map relaid out since', () => {
    const now = { x: 30, y: 25 } as Parameters<typeof restoredCamera>[1];
    expect(restoredCamera(entry(0), now)).toEqual({ x: -40, y: -10, scale: 2 });
    expect(restoredCamera(entry(0), undefined)).toEqual({ x: 0, y: 0, scale: 2 });
  });
});

describe('Ctrl+Z takes back fits', () => {
  let container: HTMLElement;
  let dispose: () => void;

  const mount = async () => {
    container = document.createElement('div');
    document.body.append(container);
    await act(async () => {
      dispose = mountMindMap(container, {
        document: { root: parseIndented('root\n\tKeep\n\t\tgood\n\tProblem'), sourceName: 'k.txt' },
        platform: {
          openTextDocument: async () => null,
          writeClipboard: async () => {},
          dispose() {},
        },
        measureText: (text, fontSize) => text.length * fontSize * 0.6,
      }).dispose;
    });
  };

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
  });

  afterEach(async () => {
    await act(async () => dispose());
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  const viewport = () => container.querySelector<HTMLElement>('.map-viewport')!;
  const scene = () => container.querySelector('.map-scene')?.getAttribute('transform');
  const texts = () =>
    [...container.querySelectorAll('.node')].map((n) => n.getAttribute('aria-label'));
  const key = (init: KeyboardEventInit) =>
    act(async () => {
      viewport().dispatchEvent(
        new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }),
      );
    });
  const undo = () => key({ key: 'z', ctrlKey: true });

  it('undoes Space and Z in the order they were made, and keeps redo', async () => {
    await mount();
    await key({ key: 'ArrowRight' });
    const before = scene();
    await key({ key: 'z' });
    expect(scene()).not.toBe(before);
    await key({ key: ' ' });
    expect(texts()).not.toContain('good');
    await undo();
    expect(texts()).toContain('good');
    await undo();
    expect(scene()).toBe(before);

    // A fit after an undo neither clears redo nor comes before it.
    await key({ key: ' ' });
    await undo();
    await key({ key: 'z' });
    await key({ key: 'y', ctrlKey: true });
    expect(texts()).not.toContain('good');
  });
});
