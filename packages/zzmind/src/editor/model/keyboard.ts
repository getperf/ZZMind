import { findNode } from '../../core/document';
import type { NodeId } from '../../core/document';
import type { PositionedNode } from '../../layout/types';
import type { EditorStore } from '../state';
import { visualTarget, type ArrowKey } from './navigation';
import { shortcutFor, type ToolbarAction } from './shortcuts';

export type { ToolbarAction } from './shortcuts';

interface MapKeyEvent {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  isComposing: boolean;
  preventDefault: () => void;
}

export function handleMapKey(
  event: MapKeyEvent,
  store: EditorStore,
  action: (name: ToolbarAction) => void,
  /** The laid-out map: arrows move the way they point on screen. */
  positions: ReadonlyMap<NodeId, PositionedNode>,
): void {
  if (event.isComposing) return;
  const { document, selectedId } = store.getSnapshot();
  const found = findNode(document.root, selectedId);
  if (!found) return;
  const { node, parent } = found;
  const shortcut = shortcutFor(event);
  if (shortcut) {
    event.preventDefault();
    action(shortcut);
    return;
  }
  if (event.altKey && parent && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
    event.preventDefault();
    store.dispatch({ type: 'reorder', id: node.id, offset: event.key === 'ArrowUp' ? -1 : 1 });
    return;
  }
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  const target = visualTarget(event.key as ArrowKey, node, parent, positions);
  if (target && 'unfold' in target) store.dispatch({ type: 'toggle-fold', id: target.unfold });
  else if (target) store.select(target.select);
}
