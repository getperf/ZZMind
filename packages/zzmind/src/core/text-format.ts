import { FormatError } from './format-error';
import type { MindMapNode } from './document';

export function parseIndented(text: string): MindMapNode {
  let serial = 0;
  let root: MindMapNode | undefined;
  const stack: MindMapNode[] = [];

  for (const [index, raw] of text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .entries()) {
    if (!raw.trim()) continue;
    const indent = raw.match(/^\s*/)?.[0] ?? '';
    if (/[^\t]/.test(indent)) throw new FormatError('tab-indent', index + 1);
    const depth = indent.length;
    if (depth > stack.length) throw new FormatError('level-skip', index + 1);
    if (depth === 0 && root) throw new FormatError('one-root', index + 1);

    const node: MindMapNode = { id: String(++serial), text: raw.slice(depth), children: [] };
    if (depth === 0) root = node;
    else {
      const parent = stack[depth - 1];
      if (!parent) throw new FormatError('no-parent', index + 1);
      parent.children.push(node);
    }
    stack[depth] = node;
    stack.length = depth + 1;
  }
  if (!root) throw new FormatError('empty');
  // Tab text has no sides: main branches alternate right, left by order. Persistent files keep theirs.
  root.children.forEach((node, index) => {
    node.side = index % 2 ? 'left' : 'right';
  });
  return root;
}

/** Automatic wrapping is never exported. Explicit multiline text is not a reversible tab format. */
export function exportBranch(node: MindMapNode, markdown = false, depth = 0): string {
  const pad = (markdown ? '    ' : '\t').repeat(depth);
  const [first = '', ...rest] = node.text.split('\n');
  return [
    pad + (markdown ? '- ' : '') + first,
    ...rest.map((line) => pad + (markdown ? '  ' : '\t') + line),
    ...node.children.map((child) => exportBranch(child, markdown, depth + 1)),
  ].join('\n');
}

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const itemHtml = (node: MindMapNode): string =>
  node.text.split('\n').map(escapeHtml).join('<br>') +
  (node.children.length
    ? `<ul>${node.children.map((child) => `<li>${itemHtml(child)}</li>`).join('')}</ul>`
    : '');

/**
 * The branch as nested `<ul>` lists, for 「Markdownとしてコピー」. Editors that
 * turn pasted HTML into Markdown (Obsidian) get a bullet list; Word and OneNote get list levels.
 * Lines of a multiline node are joined with `<br>`.
 */
export function exportBranchHtml(node: MindMapNode | readonly MindMapNode[]): string {
  const nodes = ([] as readonly MindMapNode[]).concat(node);
  return `<ul>${nodes.map((item) => `<li>${itemHtml(item)}</li>`).join('')}</ul>`;
}

/** Several branches one after another: top lines at the left edge each. */
export function exportBranches(nodes: readonly MindMapNode[], markdown = false): string {
  return nodes.map((node) => exportBranch(node, markdown)).join('\n');
}

/** Indent widths: a tab counts as four spaces, a full-width space as two. */
const INDENT = /^[\t \u00a0\u3000]*/;
const indentWidth = (indent: string): number =>
  [...indent].reduce((sum, char) => sum + (char === '\t' ? 4 : char === '　' ? 2 : 1), 0);
/** List markers taken off: `-`, `*`, `+`, `•` before a space, with an optional task box. */
const BULLET = /^[-*+•][ \t\u00a0\u3000]+(?:\[[ xX]\][ \t\u00a0\u3000]+)?/;

/**
 * Read pasted outline text. Unlike `parseIndented` it never throws: any mix of
 * tabs and spaces, Markdown bullets, skipped levels and several top lines are accepted. Levels
 * are relative: a line deeper than the one before is its child, and a line that comes back to a
 * depth between two levels joins the shallower parent. A line without a marker below a bullet,
 * indented deeper than it, continues that node's text on a new line. Ids are placeholders.
 */
export function parseOutline(text: string): MindMapNode[] {
  const top: MindMapNode[] = [];
  const stack: { width: number; node: MindMapNode; bullet: boolean }[] = [];
  let serial = 0;
  for (const raw of text.replace(/^\ufeff/, '').split(/\r\n|\r|\n/)) {
    const line = raw.replace(/[\s\u00a0\u3000]+$/, '');
    const indent = line.match(INDENT)?.[0] ?? '';
    let body = line.slice(indent.length);
    if (!body) continue;
    const width = indentWidth(indent);
    // Trailing blanks are gone, so a marker always has text after it.
    const marker = body.match(BULLET)?.[0];
    const bullet = marker !== undefined;
    if (marker) body = body.slice(marker.length);
    const last = stack.at(-1);
    if (!bullet && last?.bullet && width > last.width) {
      last.node.text += `\n${body}`;
      continue;
    }
    while (stack.length && stack.at(-1)!.width >= width) stack.pop();
    const node: MindMapNode = { id: `paste-${++serial}`, text: body, children: [] };
    const parent = stack.at(-1);
    if (parent) parent.node.children.push(node);
    else top.push(node);
    stack.push({ width, node, bullet });
  }
  return top;
}
