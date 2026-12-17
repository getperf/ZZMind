import {
  contains,
  coveringHighlight,
  findNode,
  pickedBranches,
  type MindMapDocument,
  type MindMapNode,
  type NodeId,
  type Side,
} from './document';

export type EditCommand =
  | {
      type:
        'add-child' | 'add-sibling' | 'add-sibling-before' | 'delete' | 'duplicate' | 'toggle-fold';
      id: NodeId;
    }
  /**
   * Delete the picked branches (`ids`, a multi-selection) in one history entry. `id` is the
   * cursor: the selection moves on from it as after a single delete.
   */
  | { type: 'delete-many'; id: NodeId; ids: readonly NodeId[] }
  /**
   * Emphasis on or off for the branches `ids` (the cursor `id` among them) in one history entry:
   * off when every one of them has it, else on for all. Emphasis covers the whole branch, so
   * nodes inside an emphasized branch are left out, and turning a branch on drops the flags
   * below it, which it now covers.
   */
  | { type: 'toggle-highlight'; id: NodeId; ids: readonly NodeId[] }
  | { type: 'set-text'; id: NodeId; text: string }
  /** Open the branch `levels` deep below the node and fold the nodes at that depth. */
  | { type: 'expand-to'; id: NodeId; levels: number }
  /**
   * Open the path to the node and the node itself; fold its siblings and every ancestor's
   * siblings, so only the way here stays open. What lies below the node is left as it is: the
   * digit keys choose its depth next. A toggle like Space: when that is already so, those
   * siblings open again instead.
   */
  | { type: 'focus'; id: NodeId }
  /**
   * Open the folded ancestors of the node and nothing else: a search that ends on a node found
   * inside folded branches keeps the way to it open.
   */
  | { type: 'reveal'; id: NodeId }
  | { type: 'reorder'; id: NodeId; offset: -1 | 1 }
  /**
   * Add pasted branches at the end of the node's children. Their ids are
   * replaced; children of the root are spread over the sides, the emptier side first.
   */
  | { type: 'paste-branches'; id: NodeId; branches: MindMapNode[] }
  /**
   * Without `index` the node goes to the end of another parent's children. With `index` (a
   * position in the parent's children before the node is taken out) it can also move within its
   * own parent. `side` applies to children of the root only.
   */
  | { type: 'move'; id: NodeId; parentId: NodeId; index?: number; side?: Side };

export interface CommandResult {
  document: MindMapDocument;
  selectedId: NodeId;
}

export function canMove(root: MindMapNode, id: NodeId, parentId: NodeId): boolean {
  const source = findNode(root, id);
  return (
    !!source?.parent &&
    !!findNode(root, parentId) &&
    source.parent.id !== parentId &&
    !contains(source.node, parentId)
  );
}

/** Apply one user intent to a private draft. An invalid/no-op command creates no history entry. */
export function executeCommand(
  document: MindMapDocument,
  command: EditCommand,
  allocateId: () => NodeId,
  /** The text of an added node: the editor's, in the user's language. */
  newNodeText = 'New node',
): CommandResult | undefined {
  const draft = structuredClone(document);
  const location = findNode(draft.root, command.id);
  if (!location) return undefined;
  const { node, parent } = location;
  let selectedId = node.id;

  const freshNode = (): MindMapNode => ({ id: allocateId(), text: newNodeText, children: [] });
  const cloneBranch = (original: MindMapNode): MindMapNode => ({
    ...original,
    id: allocateId(),
    children: original.children.map(cloneBranch),
  });

  // Fold changes for expand-to / focus; nothing changed means no history entry.
  let changed = false;
  const setFold = (target: MindMapNode, fold: boolean) => {
    if (!!target.fold === fold) return;
    changed = true;
    if (fold) target.fold = true;
    else delete target.fold;
  };

  switch (command.type) {
    case 'set-text':
      if (!command.text.trim() || command.text === node.text) return undefined;
      node.text = command.text;
      break;
    case 'add-child': {
      const fresh = freshNode();
      if (node === draft.root) fresh.side = 'right';
      node.children.push(fresh);
      node.fold = false;
      selectedId = fresh.id;
      break;
    }
    case 'add-sibling':
    case 'add-sibling-before': {
      if (!parent) return undefined;
      const fresh = freshNode();
      if (parent === draft.root && node.side) fresh.side = node.side;
      // Root children of both sides share one list; next to the node keeps it on the node's side.
      const offset = command.type === 'add-sibling' ? 1 : 0;
      parent.children.splice(parent.children.indexOf(node) + offset, 0, fresh);
      selectedId = fresh.id;
      break;
    }
    case 'delete':
    case 'delete-many': {
      const picked = pickedBranches(draft.root, 'ids' in command ? command.ids : [node.id]);
      const last = picked[picked.length - 1];
      if (!last) return undefined;
      const gone = new Set(picked.map((branch) => branch.id));
      // The sibling below takes the selection, so repeated Delete clears a run of siblings; the
      // last one hands it to the parent. Root children of both sides share one list: same side
      // only. A cursor inside a deleted branch moves on from the last one.
      const inside = !gone.has(node.id) && picked.some((branch) => contains(branch, node.id));
      const from = gone.has(node.id)
        ? location
        : inside
          ? findNode(draft.root, last.id)
          : undefined;
      if (from?.parent) {
        const siblings = from.parent.children;
        const below = siblings
          .slice(siblings.indexOf(from.node) + 1)
          .find(
            (sibling) =>
              !gone.has(sibling.id) &&
              (from.parent !== draft.root || sibling.side === from.node.side),
          );
        selectedId = (below ?? from.parent).id;
      }
      for (const branch of picked) {
        const owner = findNode(draft.root, branch.id)?.parent;
        owner?.children.splice(owner.children.indexOf(branch), 1);
      }
      break;
    }
    case 'duplicate': {
      if (!parent) return undefined;
      const copy = cloneBranch(node);
      parent.children.splice(parent.children.indexOf(node) + 1, 0, copy);
      selectedId = copy.id;
      break;
    }
    case 'expand-to': {
      const visit = (current: MindMapNode, level: number) => {
        if (!current.children.length) return;
        setFold(current, level >= command.levels);
        if (level < command.levels) current.children.forEach((child) => visit(child, level + 1));
      };
      visit(node, 0);
      if (!changed) return undefined;
      break;
    }
    case 'focus': {
      const path: MindMapNode[] = [];
      for (let id: NodeId | undefined = node.id; id;) {
        const found = findNode(draft.root, id);
        if (!found) break;
        path.unshift(found.node);
        id = found.parent?.id;
      }
      const siblingsFold = (fold: boolean) => {
        for (const [index, current] of path.entries()) {
          if (current.children.length) setFold(current, false);
          const next = path[index + 1];
          if (!next) break;
          for (const child of current.children) {
            if (child !== next && child.children.length) setFold(child, fold);
          }
        }
      };
      siblingsFold(true);
      // Already focused: the second press opens the siblings again.
      if (!changed) siblingsFold(false);
      if (!changed) return undefined;
      break;
    }
    case 'reveal': {
      for (let at = parent; at;) {
        setFold(at, false);
        at = findNode(draft.root, at.id)?.parent ?? null;
      }
      if (!changed) return undefined;
      break;
    }
    case 'paste-branches': {
      if (!command.branches.length) return undefined;
      const added = command.branches.map(cloneBranch);
      if (node === draft.root) {
        const count = { left: 0, right: 0 };
        for (const child of node.children) count[child.side ?? 'right'] += 1;
        for (const branch of added) {
          branch.side = count.left < count.right ? 'left' : 'right';
          count[branch.side] += 1;
        }
      } else added.forEach((branch) => delete branch.side);
      node.children.push(...added);
      node.fold = false;
      selectedId = added[0]!.id;
      break;
    }
    case 'toggle-highlight': {
      // The root covers every branch; otherwise each picked branch once, none inside another.
      const picked = command.ids.includes(draft.root.id)
        ? [draft.root]
        : pickedBranches(draft.root, command.ids);
      const targets = picked.filter((target) => !coveringHighlight(draft.root, target.id));
      if (!targets.length) return undefined;
      const on = !targets.every((target) => target.highlight);
      for (const target of targets) {
        if (on) {
          target.highlight = true;
          const clear = (below: MindMapNode) => {
            delete below.highlight;
            below.children.forEach(clear);
          };
          target.children.forEach(clear);
        } else delete target.highlight;
      }
      break;
    }
    case 'toggle-fold':
      if (!node.children.length) return undefined;
      node.fold = !node.fold;
      break;
    case 'reorder': {
      if (!parent) return undefined;
      const index = parent.children.indexOf(node);
      const adjacent = parent.children[index + command.offset];
      if (!adjacent) return undefined;
      parent.children[index] = adjacent;
      parent.children[index + command.offset] = node;
      break;
    }
    case 'move': {
      if (!parent) return undefined;
      if (command.index === undefined && !canMove(draft.root, node.id, command.parentId)) {
        return undefined;
      }
      const target = findNode(draft.root, command.parentId)?.node;
      if (!target || contains(node, target.id)) return undefined;
      const from = parent.children.indexOf(node);
      let index = Math.min(
        Math.max(command.index ?? target.children.length, 0),
        target.children.length,
      );
      if (target === parent && index > from) index -= 1;
      const side = target === draft.root ? (command.side ?? node.side ?? 'right') : undefined;
      if (target === parent && index === from && side === node.side) return undefined;
      parent.children.splice(from, 1);
      target.children.splice(index, 0, node);
      target.fold = false;
      // Only the root's children carry a side; deeper nodes follow their main branch.
      if (side) node.side = side;
      else delete node.side;
      break;
    }
  }
  return { document: draft, selectedId };
}
