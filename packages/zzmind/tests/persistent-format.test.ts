import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FormatError } from '../src/core/format-error';
import { en } from '../src/i18n/en';
import { errorText } from '../src/i18n/error-text';
import { ja } from '../src/i18n/ja';
import type { MindMapNode } from '../src/core/document';
import {
  parsePersistent,
  serializePersistent,
  type MapSettings,
} from '../src/core/persistent-format';

/** The tree without IDs, which are numbered afresh on every read. */
interface Shape {
  text: string;
  side?: string;
  fold?: boolean;
  children: Shape[];
}
const shape = (node: MindMapNode): Shape => ({
  text: node.text,
  ...(node.side ? { side: node.side } : {}),
  ...(node.fold ? { fold: true } : {}),
  children: node.children.map(shape),
});

const node = (text: string, children: MindMapNode[] = [], extra = {}): MindMapNode => ({
  id: text,
  text,
  children,
  ...extra,
});

const EXAMPLE = [
  '---',
  'mindmap: 1',
  'hspace: 75',
  'vspace: 0',
  'wrapEm: 16',
  '---',
  '',
  '- ptune KPT',
  '  - Todo <!-- mm right -->',
  '    - 週次レビュー',
  '  - Problem <!-- mm left fold -->',
  '    - 入力が途切れる',
  '',
].join('\n');

describe('an example file', () => {
  it('reads sides, folds and settings', () => {
    const map = parsePersistent(EXAMPLE);
    expect(map.persistent).toBe(true);
    expect(map.readOnly).toBe(false);
    expect(map.settings).toEqual({ hspace: 75, vspace: 0, wrapEm: 16 });
    expect(shape(map.root)).toEqual({
      text: 'ptune KPT',
      children: [
        { text: 'Todo', side: 'right', children: [{ text: '週次レビュー', children: [] }] },
        {
          text: 'Problem',
          side: 'left',
          fold: true,
          children: [{ text: '入力が途切れる', children: [] }],
        },
      ],
    });
  });

  it('saves back byte for byte when nothing changed', () => {
    const map = parsePersistent(EXAMPLE);
    expect(serializePersistent(map.root, map.settings, map.style)).toBe(EXAMPLE);
  });
});

describe('the bundled sample data/sample.md', () => {
  const text = readFileSync(new URL('../../../data/sample.md', import.meta.url), 'utf8');

  it('reads with its sides, fold and emphasis, and saves back unchanged', () => {
    const read = parsePersistent(text);
    const [site, crops, schedule, budget] = read.root.children;
    expect([site?.side, crops?.side, schedule?.side, budget?.side]).toEqual([
      'right',
      'right',
      'left',
      'left',
    ]);
    const tomatoes = crops?.children[1]?.children[0];
    expect(tomatoes?.children.at(-1)?.highlight).toBe(true);
    expect(schedule?.children.at(-1)?.fold).toBe(true);
    expect(serializePersistent(read.root, read.settings, read.style)).toBe(text);
  });
});

describe('text that needs escaping', () => {
  const texts = [
    '- dash',
    '* star',
    '+ plus',
    '# heading',
    '> quote',
    '[ ] task',
    '1. ordered',
    '2) ordered',
    '12.',
    '1\\. literal escape',
    '\\backslash',
    '  leading spaces',
    '<!-- comment -->',
    'middle <!-- mm left --> text',
    'ends like an attribute <!-- mm fold -->',
    '\\<!-- escaped already',
    'first\n- second\n\n  third\n1. fourth\n<!-- fifth',
    '',
  ];

  it('reads back unchanged, also after a second round', () => {
    const root = node(
      'root',
      texts.map((text, index) =>
        node(text, [node(`${index} child`, [], { fold: true })], {
          side: index % 3 ? 'left' : 'right',
        }),
      ),
    );
    const saved = serializePersistent(root, {});
    const read = parsePersistent(saved);
    expect(shape(read.root)).toEqual(shape(root));
    expect(serializePersistent(read.root, read.settings, read.style)).toBe(saved);
  });

  it('drops trailing spaces before the attributes, which editors strip anyway', () => {
    const root = node('root', [
      node('a  ', [], { side: 'left' }),
      node('b  ', [], { side: 'right' }),
    ]);
    const read = parsePersistent(serializePersistent(root, {}));
    expect(read.root.children[0]?.text).toBe('a');
  });

  it('keeps the attributes off a text that ends like a comment', () => {
    const root = node('root', [node('a <!-- mm fold -->', [], { side: 'left' })]);
    const read = parsePersistent(serializePersistent(root, {}));
    expect(shape(read.root).children[0]).toEqual({
      text: 'a <!-- mm fold -->',
      side: 'left',
      children: [],
    });
  });
});

describe('files changed in Obsidian', () => {
  const body = (indent: string) =>
    [
      '- root',
      `${indent}- a <!-- mm left -->`,
      `${indent}${indent}- a1`,
      `${indent}- b <!-- mm right -->`,
    ].join('\n');

  it.each([
    ['tabs', '\t'],
    ['four spaces', '    '],
    ['two spaces', '  '],
  ])('reads %s as levels and keeps them on save', (_name, indent) => {
    const text = `---\nmindmap: 1\n---\n\n${body(indent)}\n`;
    const map = parsePersistent(text);
    expect(shape(map.root).children.map((child) => child.text)).toEqual(['a', 'b']);
    expect(shape(map.root).children[0]?.children[0]?.text).toBe('a1');
    expect(serializePersistent(map.root, map.settings, map.style)).toBe(text);
  });

  it('keeps CRLF, unknown keys and their order, quoted values and a missing final newline', () => {
    const text = [
      '---',
      'tags:',
      '  - review',
      'mindmap: 1',
      'hspace: "75"',
      'aliases: [kpt]',
      '---',
      '',
      '- root',
      '\t- a <!-- mm right -->',
    ].join('\r\n');
    const map = parsePersistent(text);
    expect(map.settings).toEqual({ hspace: 75 });
    expect(serializePersistent(map.root, map.settings, map.style)).toBe(text);
  });

  it('reads `*` items, a bare `-` and continuation lines indented by Obsidian', () => {
    const map = parsePersistent('---\nmindmap: 1\n---\n* root\n\t* \n\t\tsecond line\n\t-\n');
    expect(shape(map.root).children.map((child) => child.text)).toEqual(['\nsecond line', '']);
  });
});

describe('settings in the front matter', () => {
  const read = (frontMatter: string[]) =>
    parsePersistent(['---', ...frontMatter, '---', '', '- root', ''].join('\n'));
  const save = (frontMatter: string[], settings: MapSettings) => {
    const map = read(frontMatter);
    return serializePersistent(map.root, settings, map.style).split('\n---\n')[0];
  };

  it('changes a value in place and drops one that went back to the default', () => {
    expect(save(['title: x', 'mindmap: 1', 'hspace: 75', 'wrapEm: 16'], { hspace: 100 })).toBe(
      '---\ntitle: x\nmindmap: 1\nhspace: 100',
    );
  });

  it('adds missing keys after the known ones, in a fixed order', () => {
    expect(save(['mindmap: 1', 'tags: [a]'], { wrapEm: 12, hspace: 0 })).toBe(
      '---\nmindmap: 1\nhspace: 0\nwrapEm: 12\ntags: [a]',
    );
  });

  it('ignores values out of range', () => {
    expect(read(['mindmap: 1', 'hspace: 140', 'vspace: x', 'wrapEm: 0']).settings).toEqual({});
  });

  it('treats a newer version as read only', () => {
    expect(read(['mindmap: 2']).readOnly).toBe(true);
  });
});

describe('the reading rules', () => {
  it('fills a main branch without a side by order, and drops sides below main branches', () => {
    const map = parsePersistent(
      '---\nmindmap: 1\n---\n- root\n  - a <!-- mm left -->\n  - b\n    - b1 <!-- mm left -->\n  - c\n',
    );
    expect(map.root.children.map((child) => child.side)).toEqual(['left', 'left', 'right']);
    expect(map.root.children[1]?.children[0]?.side).toBeUndefined();
  });

  it('imports a list without `mindmap` by order, without attributes, and saves it as persistent', () => {
    const map = parsePersistent('- root\n  - a <!-- mm left fold -->\n  - b\n');
    expect(map.persistent).toBe(false);
    expect(shape(map.root).children).toEqual([
      { text: 'a', side: 'right', children: [] },
      { text: 'b', side: 'left', children: [] },
    ]);
    expect(serializePersistent(map.root, map.settings, map.style)).toBe(
      '---\nmindmap: 1\n---\n\n- root\n  - a <!-- mm right -->\n  - b <!-- mm left -->\n',
    );
  });

  it.each([
    ['two roots', '- a\n- b\n', 'one-root', 2],
    ['a paragraph outside the list', '- a\ntext\n', 'not-list', 2],
    ['no list', '---\nmindmap: 1\n---\n', 'no-list', undefined],
    ['an open front matter', '---\nmindmap: 1\n- a\n', 'front-matter-end', undefined],
  ] as const)('rejects %s', (_name, text, problem, line) => {
    expect(() => parsePersistent(text)).toThrow(FormatError);
    expect(() => parsePersistent(text)).toThrow(expect.objectContaining({ problem, line }));
  });

  it('words the problem in the user language, with its line', () => {
    const error = (() => {
      try {
        parsePersistent('- a\n- b\n');
      } catch (caught) {
        return caught;
      }
    })();
    expect(errorText(ja, error, '')).toBe('2行: 根は1つにしてください');
    expect(errorText(en, error, '')).toBe('Line 2: Use a single top-level item');
  });
});
