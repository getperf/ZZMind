import { describe, expect, it } from 'vitest';
import { executeCommand } from '../src/core/commands';
import {
  coveringHighlight,
  highlightedIds,
  type MindMapDocument,
  type MindMapNode,
} from '../src/core/document';
import { parsePersistent, serializePersistent } from '../src/core/persistent-format';
import { shortcutFor } from '../src/editor/model/shortcuts';
import { layoutTree } from '../src/layout/antv-layout';
import { DEFAULT_LAYOUT } from '../src/layout/types';

const node = (id: string, children: MindMapNode[] = [], extra = {}): MindMapNode => ({
  id,
  text: id,
  children,
  ...extra,
});

describe('emphasis in the file', () => {
  const FILE = [
    '---',
    'mindmap: 1',
    '---',
    '',
    '- root <!-- mm hl -->',
    '  - a <!-- mm left fold hl -->',
    '    - a1',
    '  - b <!-- mm right future -->',
    '',
  ].join('\n');

  it('reads `hl` and keeps words it does not know, saving back byte for byte', () => {
    const map = parsePersistent(FILE);
    const [a, b] = map.root.children;
    expect(map.root.highlight).toBe(true);
    expect(a?.highlight).toBe(true);
    expect(a?.fold).toBe(true);
    expect(b?.highlight).toBeUndefined();
    expect(b?.attributes).toEqual(['future']);
    expect(serializePersistent(map.root, map.settings, map.style)).toBe(FILE);
  });
});

describe('the toggle-highlight command', () => {
  const doc = (): MindMapDocument => ({
    root: node('r', [node('a', [], { highlight: true }), node('b'), node('c')]),
    sourceName: 'test',
  });
  const run = (document: MindMapDocument, ids: string[]) =>
    executeCommand(document, { type: 'toggle-highlight', id: ids[0]!, ids }, () => 'x')!.document;
  const marked = (document: MindMapDocument) =>
    document.root.children.filter((child) => child.highlight).map((child) => child.id);

  it('turns all on when any is off, and all off when every one is on', () => {
    const on = run(doc(), ['a', 'b']);
    expect(marked(on)).toEqual(['a', 'b']);
    expect(marked(run(on, ['a', 'b']))).toEqual([]);
    expect(marked(run(doc(), ['a']))).toEqual([]);
    expect(marked(run(doc(), ['c']))).toEqual(['a', 'c']);
  });

  it('covers the whole branch: flags below go, nodes inside are left alone', () => {
    const tree = (): MindMapDocument => ({
      root: node('r', [node('a', [node('a1', [node('a11', [], { highlight: true })])]), node('b')]),
      sourceName: 'test',
    });
    const on = run(tree(), ['a']);
    const a = on.root.children[0]!;
    expect(a.highlight).toBe(true);
    expect(a.children[0]?.children[0]?.highlight).toBeUndefined();
    expect([...highlightedIds(on.root)]).toEqual(['a', 'a1', 'a11']);
    // Inside the emphasized branch nothing changes; the branch itself turns it off.
    expect(
      executeCommand(on, { type: 'toggle-highlight', id: 'a1', ids: ['a1'] }, () => 'x'),
    ).toBeUndefined();
    expect(coveringHighlight(on.root, 'a11')?.id).toBe('a');
    expect(coveringHighlight(on.root, 'a')).toBeUndefined();
    expect([...highlightedIds(run(on, ['a']).root)]).toEqual([]);
    // A picked node inside another picked branch goes with that branch.
    expect(marked(run(tree(), ['a', 'a1', 'b']))).toEqual(['a', 'b']);
  });

  it('is Ctrl+B on the map', () => {
    const key = { key: 'b', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false };
    expect(shortcutFor(key)).toBe('highlight');
    expect(shortcutFor({ ...key, ctrlKey: false })).toBeUndefined();
  });
});

describe('bold emphasis in the layout', () => {
  // Bold runs 20% wider, so a bold node is measured wider only when the profile draws it bold.
  const measure = (text: string, fontSize: number, bold = false) =>
    text.length * fontSize * (bold ? 1.2 : 1);
  const tree = node('r', [
    node('emphasized text', [node('child of it')], { highlight: true }),
    node('plain text'),
  ]);
  const width = (boldHighlight: boolean, id: string) =>
    layoutTree(tree, { ...DEFAULT_LAYOUT, boldHighlight }, measure).nodes.find(
      (placed) => placed.id === id,
    )?.width;

  it('measures emphasized nodes in bold only when the profile asks for bold', () => {
    expect(width(true, 'emphasized text')).toBeGreaterThan(width(false, 'emphasized text')!);
    expect(width(true, 'plain text')).toBe(width(false, 'plain text'));
    // The branch below is emphasized too, so it is bold as well.
    expect(width(true, 'child of it')).toBeGreaterThan(width(false, 'child of it')!);
  });
});
