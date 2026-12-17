import { describe, expect, it } from 'vitest';
import { flatten } from '../src/core/document';
import { parseIndented } from '../src/core/text-format';
import { layoutTree } from '../src/layout/antv-layout';
import { wrapText } from '../src/layout/text-layout';
import { DEFAULT_LAYOUT, type PositionedNode } from '../src/layout/types';

const measure = (text: string) =>
  [...text].reduce((sum, char) => sum + ((char.codePointAt(0) ?? 0) > 255 ? 14 : 7), 0);

it('alternates main branch sides by order, whatever their text', () => {
  const tree = parseIndented('root\n\tKPT\n\tTodo\n\ta');
  expect(tree.children.map((node) => [node.text, node.side])).toEqual([
    ['KPT', 'right'],
    ['Todo', 'left'],
    ['a', 'right'],
  ]);
});

it('rejects malformed indentation while accepting BOM and blank lines', () => {
  for (const text of ['a\n\t\tb', 'a\nb', 'a\n  b', '\n\t\n'])
    expect(() => parseIndented(text)).toThrow();
  expect(flatten(parseIndented('\uFEFFa\r\n\tb\r\n\t\r\n'))).toHaveLength(2);
});

it('wraps without losing characters, blank lines or graphemes', () => {
  const text = '日本語の長い文章（確認）、英語word boundaryと👨‍👩‍👧‍👦';
  const lines = wrapText(text, 80, measure);
  expect(lines.join('')).toBe(text);
  expect(lines.length).toBeGreaterThan(1);
  expect(lines.some((line) => line.includes('👨‍👩‍👧‍👦'))).toBe(true);
  expect(wrapText('a\n\nb', 220, measure)).toEqual(['a', '', 'b']);
  const url = 'https://example.com/averylongtoken';
  expect(wrapText(url, 30, measure).join('')).toBe(url);
});

describe('single-child bottom alignment', () => {
  const pairs = (nodes: PositionedNode[]) =>
    nodes.flatMap((parent) => {
      const children = nodes.filter((node) => node.parentId === parent.id);
      const [child] = children;
      return parent.depth > 0 && children.length === 1 && child ? [[parent, child] as const] : [];
    });
  const step = ([parent, child]: readonly [PositionedNode, PositionedNode]) =>
    Math.abs(parent.y + parent.height - (child.y + child.height));

  it('puts a single child and its parent on one underline in both directions', () => {
    const tree = parseIndented(
      [
        'r',
        '\tTodo',
        '\t\tshort',
        '\t\t\t長い本文が二行に折り返される子ノード',
        '\t\t長い本文が二行に折り返される親ノード',
        '\t\t\t子',
      ].join('\n'),
    );
    const options = { ...DEFAULT_LAYOUT, wrapEm: 120 / 16 };
    const centered = pairs(layoutTree(tree, options, measure).nodes);
    expect(centered).toHaveLength(2);
    expect(centered.every((pair) => step(pair) > 1)).toBe(true);
    const aligned = pairs(layoutTree(tree, { ...options, align: 'bottom' }, measure).nodes);
    expect(aligned.map(step)).toEqual([0, 0]);
  });
});

describe('text axis', () => {
  // Width proportional to the font size, like real text without hinting.
  const scaled = (text: string, fontSize: number) => (measure(text) * fontSize) / 14;

  it('sizes nodes by depth font size and keeps line breaks when the base size changes', () => {
    const tree = parseIndented(
      'root\n\tTodo\n\t\tとても長い本文を折り返して確認するための子ノードです',
    );
    const at = (fontSizes: number[]) =>
      layoutTree(tree, { ...DEFAULT_LAYOUT, fontSizes, wrapEm: 8 }, scaled).nodes;
    const [root, main, leaf] = at([20, 18, 16]);
    expect([root?.fontSize, main?.fontSize, leaf?.fontSize]).toEqual([20, 18, 16]);
    expect([root?.lineHeight, leaf?.lineHeight]).toEqual([24, 19]);
    expect(leaf?.height).toBe((leaf?.lines.length ?? 0) * 19 + 4);
    expect(at([14])[2]?.lines).toEqual(at([18])[2]?.lines);
  });

  it('balances wrapped lines without changing the line count or the text', () => {
    const text = 'これは折り返し位置を揃えるための少し長めの文章です';
    const greedy = wrapText(text, 140, measure);
    const balanced = wrapText(text, 140, measure, 'balanced');
    expect(balanced.join('')).toBe(text);
    expect(balanced).toHaveLength(greedy.length);
    const spread = (lines: string[]) =>
      Math.max(...lines.map((line) => measure(line))) -
      Math.min(...lines.map((line) => measure(line)));
    expect(spread(balanced)).toBeLessThan(spread(greedy));
    expect(wrapText('短い', 140, measure, 'balanced')).toEqual(['短い']);
  });

  it('adds bottom padding for underlines', () => {
    const tree = parseIndented('root\n\tTodo');
    const node = (padBottom: number) =>
      layoutTree(tree, { ...DEFAULT_LAYOUT, padBottom }, measure).nodes[1]?.height ?? 0;
    expect(node(3) - node(0)).toBe(3);
  });
});
