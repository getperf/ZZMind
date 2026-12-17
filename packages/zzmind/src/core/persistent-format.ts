import type { MindMapNode } from './document';
import { FormatError } from './format-error';

/**
 * The persistent file: a Markdown bullet list under a front matter (docs/file-format.md).
 * Node attributes ride on a trailing HTML comment, `<!-- mm left fold -->`, so every Markdown
 * viewer hides them. Node IDs are never written; reading numbers the nodes afresh.
 */
const PERSISTENT_VERSION = 1;

/** Per-map view settings. A missing key means the default, and is not written. */
export interface MapSettings {
  /** Horizontal and vertical gap as slider positions, 0-100 (`layout/spacing.ts`). */
  hspace?: number;
  vspace?: number;
  /** Wrap width in em; missing means the profile's own. */
  wrapEm?: number;
}

/** How the file was written, kept so an unchanged map saves back byte for byte. */
export interface FileStyle {
  eol: '\n' | '\r\n';
  /** One level of indent as found in the file: a tab, or a run of spaces. */
  indent: string;
  finalNewline: boolean;
  /** Front matter lines between the `---` markers; null when the file had none. */
  frontMatter: string[] | null;
  /** Lines between the front matter and the root item, such as a blank line. */
  preamble: string[];
}

export interface PersistentMap {
  root: MindMapNode;
  settings: MapSettings;
  /** False when the file had no `mindmap` key: an import, with sides decided by order. */
  persistent: boolean;
  /** The file is from a newer version: show it, but do not save over it. */
  readOnly: boolean;
  style: FileStyle;
}

export const DEFAULT_STYLE: FileStyle = {
  eol: '\n',
  indent: '  ',
  finalNewline: true,
  frontMatter: null,
  preamble: [''],
};

const SETTING_KEYS = ['hspace', 'vspace', 'wrapEm'] as const;
const KNOWN_KEYS = ['mindmap', ...SETTING_KEYS] as const;
type KnownKey = (typeof KNOWN_KEYS)[number];

const KEY_LINE = /^(mindmap|hspace|vspace|wrapEm)\s*:\s*(.*?)\s*$/;
const ITEM = /^([ \t]*)[-*+](?:[ \t]+(.*)|[ \t]*)$/;
/** The attribute comment at the end of an item's first line; an escaped `\<!--` is text. */
const ATTRIBUTES = /[ \t]*(?<!\\)<!--[ \t]*mm\b(.*?)-->[ \t]*$/;

const scalar = (raw: string): number | undefined => {
  const value = Number(raw.replace(/^(['"])(.*)\1$/, '$2'));
  return raw !== '' && Number.isFinite(value) ? value : undefined;
};

const columns = (indent: string): number =>
  [...indent].reduce((width, char) => (char === '\t' ? width + 4 - (width % 4) : width + 1), 0);

// --- Text escapes -------------------------------------------------------------------------
// A line of text must not read as Markdown structure or as our comment. `<!--` becomes `\<!--`
// anywhere; a line that would open a list, heading, quote, task, or lose its leading spaces gets
// a leading `\`; `1.` becomes `1\.`, since viewers would show a `\` before a digit.

const BLOCK_START = /^(?:[-*+>#\\[ \t]|\d+\\[.)])/;

function escapeLine(line: string): string {
  const text = line.replace(/<!--/g, '\\<!--');
  const ordered = /^(\d+)([.)])(?=[ \t]|$)/.exec(text);
  if (ordered) return `${ordered[1]}\\${ordered[2]}${text.slice(ordered[0].length)}`;
  return BLOCK_START.test(text) ? `\\${text}` : text;
}

function unescapeLine(line: string): string {
  const text = /^\d+\\[.)]/.test(line)
    ? line.replace(/^(\d+)\\/, '$1')
    : line.startsWith('\\')
      ? line.slice(1)
      : line;
  return text.replace(/\\<!--/g, '<!--');
}

// --- Reading ------------------------------------------------------------------------------

interface Open {
  node: MindMapNode;
  /** Column of the item's marker. */
  indent: number;
  depth: number;
}

function splitFrontMatter(lines: string[]): { frontMatter: string[] | null; body: number } {
  if (lines[0] !== '---') return { frontMatter: null, body: 0 };
  const end = lines.indexOf('---', 1);
  if (end < 0) throw new FormatError('front-matter-end');
  return { frontMatter: lines.slice(1, end), body: end + 1 };
}

function readSettings(frontMatter: string[] | null) {
  const values: Partial<Record<KnownKey, number>> = {};
  let present = false;
  for (const line of frontMatter ?? []) {
    const match = KEY_LINE.exec(line);
    if (!match) continue;
    const key = match[1] as KnownKey;
    if (key === 'mindmap') present = true;
    const value = scalar(match[2] ?? '');
    if (value !== undefined) values[key] = value;
  }
  return { settings: cleanSettings(values), present, version: values.mindmap };
}

/** The settings within their ranges; anything else is left to the default. */
function cleanSettings(values: Partial<Record<KnownKey, number>>): MapSettings {
  const settings: MapSettings = {};
  if (values.hspace !== undefined && values.hspace >= 0 && values.hspace <= 100)
    settings.hspace = values.hspace;
  if (values.vspace !== undefined && values.vspace >= 0 && values.vspace <= 100)
    settings.vspace = values.vspace;
  if (values.wrapEm !== undefined && values.wrapEm > 0) settings.wrapEm = values.wrapEm;
  return settings;
}

interface Body {
  root: MindMapNode;
  /** Lines between the start and the root item, such as a blank line. */
  preamble: string[];
  /** One level of indent as found, if any item was indented. */
  indentUnit: string | undefined;
}

/**
 * Reads the bullet list from `lines[from]` on: the part a file and a block share. `present`
 * says the text was written by this app; without it, an import keeps no attributes and main
 * branches take their sides by order.
 */
function readBody(lines: readonly string[], from: number, present: boolean): Body {
  let serial = 0;
  let root: MindMapNode | undefined;
  let indentUnit: string | undefined;
  const preamble: string[] = [];
  const stack: Open[] = [];
  /** Blank lines seen inside the current node; kept only if its text continues after them. */
  let blanks = 0;

  for (let index = from; index < lines.length; index++) {
    const raw = lines[index] ?? '';
    const lineNo = index + 1;
    if (!raw.trim()) {
      if (root) blanks++;
      else preamble.push(raw);
      continue;
    }
    const item = ITEM.exec(raw);
    if (item) {
      const indentText = item[1] ?? '';
      const indent = columns(indentText);
      while (stack.length && (stack[stack.length - 1]?.indent ?? 0) >= indent) stack.pop();
      const parent = stack[stack.length - 1];
      if (!parent && root) throw new FormatError('one-root', lineNo);
      if (parent && !indentUnit) indentUnit = indentText;

      let first = item[2] ?? '';
      const node: MindMapNode = { id: String(++serial), text: '', children: [] };
      const attributes = ATTRIBUTES.exec(first);
      if (attributes) {
        first = first.slice(0, attributes.index);
        for (const word of (attributes[1] ?? '').trim().split(/\s+/)) {
          if (word === 'left' || word === 'right') node.side = word;
          else if (word === 'fold') node.fold = true;
          else if (word === 'hl') node.highlight = true;
          else if (word) (node.attributes ??= []).push(word);
        }
      }
      node.text = unescapeLine(first);
      if (parent) parent.node.children.push(node);
      else root = node;
      const depth = parent ? parent.depth + 1 : 0;
      if (depth !== 1) delete node.side;
      stack.push({ node, indent, depth });
      blanks = 0;
      continue;
    }

    const current = stack[stack.length - 1];
    const indent = columns(/^[ \t]*/.exec(raw)?.[0] ?? '');
    if (!current || indent <= current.indent) throw new FormatError('not-list', lineNo);
    // A continuation line of the current node's text, indented past its marker.
    const content = raw.replace(/^[ \t]*/, '');
    current.node.text += '\n'.repeat(blanks + 1) + unescapeLine(content);
    blanks = 0;
  }
  if (!root) throw new FormatError('no-list');

  root.children.forEach((node, index) => {
    if (!present || !node.side) node.side = index % 2 ? 'left' : 'right';
  });
  if (!present) {
    // An import keeps no attributes but the order-based sides.
    const strip = (node: MindMapNode) => {
      delete node.fold;
      delete node.highlight;
      delete node.attributes;
      node.children.forEach(strip);
    };
    strip(root);
  }
  return { root, preamble, indentUnit };
}

/** The text as lines, without a BOM and the final line break. */
function textLines(text: string) {
  const source = text.replace(/^\uFEFF/, '');
  const eol: FileStyle['eol'] = source.includes('\r\n') ? '\r\n' : '\n';
  const finalNewline = /\r?\n$/.test(source);
  const lines = source.split(/\r?\n/);
  if (finalNewline) lines.pop();
  return { lines, eol, finalNewline };
}

/** Reads a persistent file, or a plain Markdown bullet list as an import. */
export function parsePersistent(text: string): PersistentMap {
  const { lines, eol, finalNewline } = textLines(text);
  const { frontMatter, body } = splitFrontMatter(lines);
  const { settings, present, version } = readSettings(frontMatter);
  const { root, preamble, indentUnit } = readBody(lines, body, present);

  return {
    root,
    settings,
    persistent: present,
    readOnly: present && version !== undefined && version > PERSISTENT_VERSION,
    style: {
      eol,
      indent: indentUnit ?? DEFAULT_STYLE.indent,
      finalNewline,
      frontMatter,
      preamble,
    },
  };
}

// --- Writing ------------------------------------------------------------------------------

function writeFrontMatter(lines: string[] | null, settings: MapSettings): string[] {
  const wanted: Partial<Record<KnownKey, number>> = { mindmap: PERSISTENT_VERSION };
  for (const key of SETTING_KEYS) if (settings[key] !== undefined) wanted[key] = settings[key];

  const out: string[] = [];
  const written = new Set<KnownKey>();
  let lastKnown = -1;
  for (const line of lines ?? []) {
    const match = KEY_LINE.exec(line);
    if (!match) {
      out.push(line);
      continue;
    }
    const key = match[1] as KnownKey;
    const value = wanted[key];
    if (value === undefined || written.has(key)) continue;
    // Keep the line as it was when the value is unchanged, so the file does not churn.
    out.push(scalar(match[2] ?? '') === value ? line : `${key}: ${value}`);
    written.add(key);
    lastKnown = out.length - 1;
  }
  const missing = KNOWN_KEYS.filter((key) => wanted[key] !== undefined && !written.has(key)).map(
    (key) => `${key}: ${wanted[key]}`,
  );
  out.splice(lastKnown + 1, 0, ...missing);
  return out;
}

function writeNode(node: MindMapNode, depth: number, indent: string, out: string[]): void {
  const pad = indent.repeat(depth);
  const [first = '', ...rest] = node.text.split('\n');
  const words = [
    depth === 1 ? node.side : undefined,
    node.fold ? 'fold' : undefined,
    node.highlight ? 'hl' : undefined,
    ...(node.attributes ?? []),
  ].filter(Boolean);
  const head = escapeLine(first);
  const comment = words.length ? ` <!-- mm ${words.join(' ')} -->` : '';
  out.push(`${pad}-${head || comment ? ' ' : ''}${head}${head ? comment : comment.trimStart()}`);
  for (const line of rest) out.push(line ? `${pad}  ${escapeLine(line)}` : '');
  for (const child of node.children) writeNode(child, depth + 1, indent, out);
}

/** Writes the map; `style` from `parsePersistent` keeps the file's own layout of lines. */
export function serializePersistent(
  root: MindMapNode,
  settings: MapSettings,
  style: FileStyle = DEFAULT_STYLE,
): string {
  // A file that had no front matter gets the blank line a new one has.
  const preamble = style.frontMatter === null && !style.preamble.length ? [''] : style.preamble;
  const lines = ['---', ...writeFrontMatter(style.frontMatter, settings), '---', ...preamble];
  writeNode(root, 0, style.indent, lines);
  return lines.join(style.eol) + (style.finalNewline ? style.eol : '');
}

// --- Code blocks ----------------------------------------------------------------------------
// A map pasted into a note: no front matter there, so the first
// line carries the version and the settings, `<!-- mindmap 1 wrapEm=25 -->`. The rest is the
// same bullet list as a file. The language name is the product's, zzmind.

/** The code block's language name. */
export const BLOCK_LANGUAGE = 'zzmind';

const BLOCK_HEADER = /^[ \t]*<!--[ \t]*mindmap\b(.*?)-->[ \t]*$/;

/** What a block holds. It is only looked at, so a newer version is shown all the same. */
export interface MapBlock {
  root: MindMapNode;
  settings: MapSettings;
  /** The version the header names; undefined for a block without one (a plain bullet list). */
  version: number | undefined;
  /**
   * The block's height in px, `height=600`: written by hand, never
   * by the copy. Missing means the viewer chooses. Only blocks have it; a file has no use for it.
   */
  height?: number;
}

/** The heights a block may ask for; anything else is left to the viewer. */
const BLOCK_HEIGHT = { min: 80, max: 4000 };

/** Reads a block's text (between the fences). Throws, as `parsePersistent`, on what is no map. */
export function parseBlock(text: string): MapBlock {
  const { lines } = textLines(text);
  const first = lines.findIndex((line) => line.trim() !== '');
  const header = first >= 0 ? BLOCK_HEADER.exec(lines[first] ?? '') : null;
  const values: Partial<Record<KnownKey, number>> = {};
  let height: number | undefined;
  if (header) {
    const [version, ...pairs] = (header[1] ?? '').trim().split(/\s+/);
    const number = scalar(version ?? '');
    if (number !== undefined) values.mindmap = number;
    for (const pair of pairs) {
      const [key = '', raw = ''] = pair.split('=');
      const value = scalar(raw);
      if (key === 'height' && value !== undefined) {
        if (value >= BLOCK_HEIGHT.min && value <= BLOCK_HEIGHT.max) height = Math.round(value);
      } else if ((SETTING_KEYS as readonly string[]).includes(key) && value !== undefined)
        values[key as KnownKey] = value;
    }
  }
  const { root } = readBody(lines, header ? first + 1 : 0, !!header);
  return {
    root,
    settings: cleanSettings(values),
    version: values.mindmap,
    ...(height !== undefined ? { height } : {}),
  };
}

/** The block's text: the header line, then the list with two-space indents. No fences. */
export function serializeBlock(root: MindMapNode, settings: MapSettings): string {
  const words = [`mindmap ${PERSISTENT_VERSION}`];
  for (const key of SETTING_KEYS)
    if (settings[key] !== undefined) words.push(`${key}=${settings[key]}`);
  const lines = [`<!-- ${words.join(' ')} -->`];
  writeNode(root, 0, DEFAULT_STYLE.indent, lines);
  return lines.join('\n');
}

/**
 * The block with its fences, ready to paste into a note. The fence is longer than any run of
 * backticks in the text, so a node's text can never close it.
 */
export function fenceBlock(body: string): string {
  const longest = Math.max(0, ...(body.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `${fence}${BLOCK_LANGUAGE}\n${body}\n${fence}\n`;
}
