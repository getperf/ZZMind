export type NodeId = string;
export type Side = 'left' | 'right';

export interface MindMapNode {
  id: NodeId;
  text: string;
  children: MindMapNode[];
  side?: Side;
  fold?: boolean;
  /** Emphasized (`hl` in the file): drawn as the profile's emphasis says. */
  highlight?: boolean;
  /**
   * Attribute words this version does not know, kept so a file from a newer version loses
   * nothing when it is saved here.
   */
  attributes?: string[];
}

export interface MindMapDocument {
  root: MindMapNode;
  sourceName: string;
}

export interface NodeLocation {
  node: MindMapNode;
  parent: MindMapNode | null;
}

export function findNode(
  root: MindMapNode,
  id: NodeId,
  parent: MindMapNode | null = null,
): NodeLocation | undefined {
  if (root.id === id) return { node: root, parent };
  for (const child of root.children) {
    const found = findNode(child, id, root);
    if (found) return found;
  }
  return undefined;
}

export function flatten(root: MindMapNode, visibleOnly = false): MindMapNode[] {
  return [
    root,
    ...(!visibleOnly || !root.fold
      ? root.children.flatMap((child) => flatten(child, visibleOnly))
      : []),
  ];
}

export function contains(root: MindMapNode, id: NodeId): boolean {
  return findNode(root, id) !== undefined;
}

export function nextSerial(root: MindMapNode): number {
  return Math.max(
    0,
    ...flatten(root)
      .map((node) => Number(node.id))
      .filter(Number.isFinite),
  );
}

/**
 * The branches a multi-selection picks out: in document order, without
 * the root and without nodes inside another picked branch, so no branch is taken twice.
 */
export function pickedBranches(root: MindMapNode, ids: Iterable<NodeId>): MindMapNode[] {
  const wanted = new Set(ids);
  const picked: MindMapNode[] = [];
  const visit = (node: MindMapNode) => {
    if (node !== root && wanted.has(node.id)) picked.push(node);
    else node.children.forEach(visit);
  };
  visit(root);
  return picked;
}

/** The nodes drawn emphasized: each `highlight` node and everything below it. */
export function highlightedIds(root: MindMapNode, inherited = false): Set<NodeId> {
  const ids = new Set<NodeId>();
  const visit = (node: MindMapNode, on: boolean) => {
    const here = on || !!node.highlight;
    if (here) ids.add(node.id);
    node.children.forEach((child) => visit(child, here));
  };
  visit(root, inherited);
  return ids;
}

/** The nearest ancestor (not the node itself) whose emphasis covers the node, if any. */
export function coveringHighlight(root: MindMapNode, id: NodeId): MindMapNode | undefined {
  let found: MindMapNode | undefined;
  const visit = (node: MindMapNode, cover: MindMapNode | undefined): boolean => {
    if (node.id === id) {
      found = cover;
      return true;
    }
    const next = node.highlight ? node : cover;
    return node.children.some((child) => visit(child, next));
  };
  visit(root, undefined);
  return found;
}

const cloneNode = (node: MindMapNode): MindMapNode => ({
  ...node,
  children: node.children.map(cloneNode),
  ...(node.attributes ? { attributes: [...node.attributes] } : {}),
});

/**
 * The map to hand on for picked branches, always with one
 * root: one branch is its own root; several hang as main branches under a copy of the map's
 * root. A main branch keeps its side; one from deeper takes its side by order when read. A
 * branch drawn emphasized through an ancestor carries the emphasis itself, so it looks the same.
 */
export function excerptMap(root: MindMapNode, branches: readonly MindMapNode[]): MindMapNode {
  // Under a copied emphasized root, the root's own `hl` covers every branch already.
  const covered = branches.length > 1 && !!root.highlight;
  const copy = (branch: MindMapNode): MindMapNode => {
    const node = cloneNode(branch);
    if (!covered && !node.highlight && coveringHighlight(root, branch.id)) node.highlight = true;
    return node;
  };
  if (branches.length === 1 && branches[0]) {
    const single = copy(branches[0]);
    delete single.side;
    return single;
  }
  const mainIds = new Set(root.children.map((child) => child.id));
  const { children: _children, ...top } = root;
  return {
    ...top,
    ...(root.attributes ? { attributes: [...root.attributes] } : {}),
    children: branches.map((branch) => {
      const node = copy(branch);
      if (!mainIds.has(branch.id)) delete node.side;
      return node;
    }),
  };
}
