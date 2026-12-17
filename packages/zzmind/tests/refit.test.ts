// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { parseIndented } from '../src/core/text-format';
import { mountMindMap } from '../src/editor/mount';

const cleanups: (() => void)[] = [];

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
});

afterEach(async () => {
  await act(async () => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
  });
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A branch tall enough that Z fits it by height, so a wider vertical gap changes the zoom. */
async function mountTallBranch() {
  const host = document.createElement('div');
  document.body.append(host);
  const children = Array.from({ length: 20 }, (_, i) => `\t\tchild ${i}`).join('\n');
  await act(async () => {
    const mounted = mountMindMap(host, {
      document: { root: parseIndented(`root\n\tbranch\n${children}`), sourceName: 'test.txt' },
      platform: {
        openTextDocument: async () => null,
        writeClipboard: async () => {},
        dispose: () => {},
      },
      measureText: (text) => text.length * 16,
    });
    cleanups.push(mounted.dispose);
  });
  const viewport = host.querySelector('.map-viewport');
  const key = (key: string) =>
    act(async () => {
      viewport?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    });
  /** Alt+wheel: rolled away (negative) lays the map out taller, with wider vertical gaps. */
  const taller = (deltaY: number) =>
    act(async () => {
      viewport?.dispatchEvent(
        new WheelEvent('wheel', { deltaY, altKey: true, bubbles: true, cancelable: true }),
      );
    });
  const zoom = () => host.querySelector('.map-scene')?.getAttribute('transform')?.split('scale')[1];
  const actual = async () => {
    await act(async () => host.querySelector<HTMLButtonElement>('.main-menu-button')!.click());
    const item = [...host.querySelectorAll<HTMLButtonElement>('.main-menu-list button')].find(
      (b) => b.querySelector('.menu-label')?.textContent === '等倍',
    );
    await act(async () => item!.click());
  };
  // Select the branch.
  await key('ArrowRight');
  return { key, taller, actual, zoom };
}

it('fits the branch again after Z when a step relays out the map, until the view moves', async () => {
  const map = await mountTallBranch();
  await map.key('z');
  const fitted = map.zoom();
  await map.taller(-500);
  const refitted = map.zoom();
  expect(refitted).not.toBe(fitted);
  await map.taller(500);
  expect(map.zoom()).toBe(fitted);
  // A zoom ends the refit; later steps keep the zoom again.
  await map.actual();
  await map.taller(-500);
  expect(map.zoom()).toBe('(1)');
});
