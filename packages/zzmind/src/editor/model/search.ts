import { findNode, flatten, type MindMapNode, type NodeId } from '../../core/document';

/**
 * Search in the map: what matches a query, read from the document rather than from what is
 * drawn, so folded branches, nodes drawn as grey bars and words across a wrapped line are found.
 */

/** Case, full-width and half-width forms and runs of white space do not matter. */
export function normalizeSearch(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * The nodes whose text holds the query, in document order (the Markdown's, top to bottom), folded
 * branches included. A line break in a node matches a space or nothing, so a phrase split over
 * two lines is found in English and in Japanese.
 */
export function searchMatches(root: MindMapNode, query: string): NodeId[] {
  const needle = normalizeSearch(query);
  if (!needle) return [];
  return flatten(root)
    .filter((node) => {
      const spaced = normalizeSearch(node.text);
      const joined = normalizeSearch(node.text.replace(/\s*\n\s*/g, ''));
      return spaced.includes(needle) || joined.includes(needle);
    })
    .map((node) => node.id);
}

/** The folded ancestors of a node, outermost first: what hides it. */
export function foldedAncestors(root: MindMapNode, id: NodeId): NodeId[] {
  const folded: NodeId[] = [];
  for (let found = findNode(root, id); found?.parent; found = findNode(root, found.parent.id)) {
    if (found.parent.fold) folded.unshift(found.parent.id);
  }
  return folded;
}

/**
 * The tree as shown while searching: the way to `id` open. Only a copy for the layout; the
 * document keeps its folds until the search ends on the node (`reveal` command).
 */
export function withPathOpen(root: MindMapNode, id: NodeId | undefined): MindMapNode {
  const open = new Set(id === undefined ? [] : foldedAncestors(root, id));
  if (!open.size) return root;
  const visit = (node: MindMapNode): MindMapNode => {
    if (!open.has(node.id) && !node.children.some((child) => containsAny(child, open))) return node;
    const copy: MindMapNode = { ...node, children: node.children.map(visit) };
    if (open.has(node.id)) delete copy.fold;
    return copy;
  };
  return visit(root);
}

const containsAny = (node: MindMapNode, ids: ReadonlySet<NodeId>): boolean =>
  ids.has(node.id) || node.children.some((child) => containsAny(child, ids));

/** The match after (`step` 1) or before (-1) `index`, wrapping around at either end. */
export function stepMatch(index: number, count: number, step: 1 | -1): number {
  if (!count) return -1;
  return (((index + step) % count) + count) % count;
}
