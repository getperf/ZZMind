// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { executeCommand } from '../src/core/commands';
import { findNode, flatten, type MindMapDocument } from '../src/core/document';
import { parseIndented } from '../src/core/text-format';
import { mountMindMap } from '../src/editor/mount';

// root ─ A ─ A1 ─ A1a ─ A1a1
//      │    └ A2 ─ A2a
//      └ B ─ B1 ─ B1a
const doc = (): MindMapDocument => ({
  root: parseIndented(
    'root\n\tA\n\t\tA1\n\t\t\tA1a\n\t\t\t\tA1a1\n\t\tA2\n\t\t\tA2a\n\tB\n\t\tB1\n\t\t\tB1a',
  ),
  sourceName: 'f.txt',
});
const idOf = (document: MindMapDocument, text: string) =>
  flatten(document.root).find((node) => node.text === text)!.id;
const visible = (document: MindMapDocument) =>
  flatten(document.root, true).map((node) => node.text);
const run = (document: MindMapDocument, command: Parameters<typeof executeCommand>[1]) =>
  executeCommand(document, command, () => 'new')?.document;

describe('fold commands for reading', () => {
  it('opens N levels below the selected node only', () => {
    const start = doc();
    const a = idOf(start, 'A');
    const one = run(start, { type: 'expand-to', id: a, levels: 1 })!;
    expect(visible(one)).toEqual(['root', 'A', 'A1', 'A2', 'B', 'B1', 'B1a']);
    const two = run(one, { type: 'expand-to', id: a, levels: 2 })!;
    expect(visible(two)).toEqual(['root', 'A', 'A1', 'A1a', 'A2', 'A2a', 'B', 'B1', 'B1a']);
    // Nothing to change: no command result, so no history entry.
    expect(run(two, { type: 'expand-to', id: a, levels: 2 })).toBeUndefined();
    // From the root it applies to the whole map.
    const whole = run(start, { type: 'expand-to', id: start.root.id, levels: 2 })!;
    expect(visible(whole)).toEqual(['root', 'A', 'A1', 'A2', 'B', 'B1']);
  });

  it('keeps only the way to the node open and leaves what is below it as it was', () => {
    const start = doc();
    const a1 = idOf(start, 'A1');
    const focused = run(start, { type: 'focus', id: a1 })!;
    expect(visible(focused)).toEqual(['root', 'A', 'A1', 'A1a', 'A1a1', 'A2', 'B']);
    // Pressed again it opens those siblings, and again it folds them: a toggle like Space.
    const reopened = run(focused, { type: 'focus', id: a1 })!;
    expect(visible(reopened)).toEqual(visible(start));
    expect(visible(run(reopened, { type: 'focus', id: a1 })!)).toEqual(visible(focused));
    // Nothing to fold or open (only leaves beside the way): no history entry.
    const leafy = parseIndented('root\n\tA\n\t\tA1\n\tB');
    const only = { root: leafy, sourceName: 'x.txt' };
    expect(run(only, { type: 'focus', id: idOf(only, 'A1') })).toBeUndefined();
    // A folded node below stays folded; the node itself opens. Digits choose the depth next.
    const folded = run(start, { type: 'expand-to', id: a1, levels: 1 })!;
    const closed = run(folded, { type: 'toggle-fold', id: a1 })!;
    expect(visible(run(closed, { type: 'focus', id: a1 })!)).toEqual([
      'root',
      'A',
      'A1',
      'A1a',
      'A2',
      'B',
    ]);
    expect(findNode(closed.root, idOf(start, 'A1a'))?.node.fold).toBe(true);
  });

  it('opens everything below with expand-all (levels Infinity)', () => {
    const start = doc();
    const closed = run(start, { type: 'expand-to', id: start.root.id, levels: 1 })!;
    const all = run(closed, {
      type: 'expand-to',
      id: idOf(start, 'A'),
      levels: Number.POSITIVE_INFINITY,
    })!;
    expect(visible(all)).toEqual(['root', 'A', 'A1', 'A1a', 'A1a1', 'A2', 'A2a', 'B']);
  });
});

describe('keys and the context menu', () => {
  let container: HTMLElement;
  let dispose: () => void;

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    container = document.createElement('div');
    document.body.append(container);
    await act(async () => {
      dispose = mountMindMap(container, {
        document: doc(),
        platform: {
          openTextDocument: async () => null,
          writeClipboard: async () => {},
          dispose() {},
        },
        measureText: (text, fontSize) => text.length * fontSize * 0.6,
      }).dispose;
    });
  });

  afterEach(async () => {
    await act(async () => dispose());
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  const viewport = () => container.querySelector<HTMLElement>('.map-viewport')!;
  const texts = () =>
    [...container.querySelectorAll('.node')].map((n) => n.getAttribute('aria-label'));
  const selected = () => container.querySelector('.node.selected')?.getAttribute('aria-label');
  const menu = () => container.querySelector<HTMLElement>('.map-context-menu');
  const item = (label: string) =>
    [...(menu()?.querySelectorAll('button') ?? [])].find((b) => b.textContent === label)!;
  const key = (target: HTMLElement, init: KeyboardEventInit) =>
    act(async () => {
      target.dispatchEvent(
        new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }),
      );
    });
  const rightClick = (target: Element) =>
    act(async () => {
      target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    });

  it('opens one level with 1, goes home with Home, and undoes the fold with Ctrl+Z', async () => {
    await key(viewport(), { key: 'ArrowRight' });
    expect(selected()).toBe('A');
    await key(viewport(), { key: '1' });
    expect(texts()).not.toContain('A1a');
    await key(viewport(), { key: 'Home' });
    expect(selected()).toBe('root');
    await key(viewport(), { key: 'z', ctrlKey: true });
    expect(texts()).toContain('A1a');
  });

  it('selects the node on right-click and runs the chosen item', async () => {
    await rightClick(container.querySelector('.node[aria-label="B"]')!);
    expect(selected()).toBe('B');
    expect(menu()).not.toBeNull();
    expect(document.activeElement?.closest('.map-context-menu')).toBe(menu());
    await act(async () => item('ここだけ開く (Shift+Space)').click());
    expect(menu()).toBeNull();
    expect(texts()).toEqual(expect.arrayContaining(['root', 'A', 'B', 'B1', 'B1a']));
    expect(texts()).not.toContain('A1');
    expect(document.activeElement).toBe(viewport());
  });

  it('opens beside the selection with Shift+F10, disables root-only no-ops, closes on Esc', async () => {
    await key(viewport(), { key: 'F10', shiftKey: true });
    expect(menu()).not.toBeNull();
    expect(item('削除 (Delete)').disabled).toBe(true);
    await key(document.activeElement as HTMLElement, { key: 'Escape' });
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(viewport());
    // The background menu has only the view items and the key list. (The contextmenu event that follows the
    // menu key is skipped for a moment, so move the clock past it.)
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 1000);
    await rightClick(viewport());
    expect([...menu()!.querySelectorAll('button')].map((b) => b.textContent)).toEqual([
      '全体表示 (Shift+Z)',
      '中心へ (Home)',
      'キー一覧 (?)',
    ]);
  });

  it('lists view, then fold, then edit items, with expand-all on 0 too', async () => {
    await rightClick(container.querySelector('.node[aria-label="A"]')!);
    const labels = [...menu()!.querySelectorAll('button')].map((b) => b.textContent);
    expect(labels.indexOf('枝に合わせる（続けて広く） (Z)')).toBe(0);
    expect(labels.indexOf('折り畳み (Space)')).toBeLessThan(labels.indexOf('子追加 (Tab)'));
    expect(labels.indexOf('中心へ (Home)')).toBeLessThan(labels.indexOf('折り畳み (Space)'));
    await key(viewport(), { key: 'Escape' });
    await key(viewport(), { key: '1' });
    expect(texts()).not.toContain('A1a1');
    await rightClick(container.querySelector('.node[aria-label="A"]')!);
    await act(async () => item('その下をすべて開く (0)').click());
    expect(texts()).toContain('A1a1');
    await key(viewport(), { key: '1' });
    expect(texts()).not.toContain('A1a1');
    await key(viewport(), { key: '0' });
    expect(texts()).toContain('A1a1');
  });
});
