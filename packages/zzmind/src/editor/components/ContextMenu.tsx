import { useLayoutEffect, useRef, useState } from 'react';
import type { NodeId } from '../../core/document';
import { useMessages } from '../../i18n/react';
import { keyHint, labelWithKey, type ToolbarAction } from '../model/shortcuts';
import './context-menu.css';

/** Where the menu opens, in viewport coordinates; `nodeId` null is the background menu. */
export interface MenuRequest {
  x: number;
  y: number;
  nodeId: NodeId | null;
}

/** What the menu needs to know about its node, to disable items that would do nothing. */
export interface MenuNode {
  isRoot: boolean;
  hasChildren: boolean;
  /** Nodes selected: with more than one, only what acts on all of them is offered. */
  count?: number;
}

type Item = ToolbarAction | '-' | 'expand-row';

// View, then folds, then edits: reading comes first on a map being looked over.
const NODE_ITEMS: Item[] = [
  'fit-branch',
  'fit',
  'root',
  '-',
  'fold',
  'focus',
  'expand-row',
  'expand-all',
  '-',
  'child',
  'sibling',
  'sibling-before',
  'edit',
  'highlight',
  'duplicate',
  'delete',
  '-',
  'cut',
  'copy',
  'copy-markdown',
  'copy-block',
];
const BACKGROUND_ITEMS: Item[] = ['fit', 'root', '-', 'help'];
// A multi-selection: emphasis, delete and the clipboard only.
const SELECTION_ITEMS: Item[] = [
  'highlight',
  'delete',
  '-',
  'cut',
  'copy',
  'copy-markdown',
  'copy-block',
];
const MENU_LEVELS = [1, 2, 3] as const;

function disabled(action: ToolbarAction, node: MenuNode | undefined): boolean {
  if (!node) return false;
  if (node.isRoot && ['sibling', 'sibling-before', 'duplicate', 'delete', 'cut'].includes(action)) {
    return true;
  }
  return !node.hasChildren && (action === 'fold' || action.startsWith('expand-'));
}

interface Props {
  request: MenuRequest;
  node?: MenuNode | undefined;
  /** Viewport size, to keep the menu inside it. */
  bounds: { width: number; height: number };
  onAction: (action: ToolbarAction) => void;
  onClose: () => void;
}

/**
 * Right-click (or the menu key / Shift+F10) menu over the map. Labels and keys come from the
 * shortcut table, so the menu always shows the key that does the same thing.
 */
export function ContextMenu({ request, node, bounds, onAction, onClose }: Props) {
  const m = useMessages();
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ x: request.x, y: request.y });

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    // Flip or shift so the whole menu stays inside the viewport.
    const { offsetWidth: width, offsetHeight: height } = element;
    const x = request.x + width > bounds.width ? Math.max(0, request.x - width) : request.x;
    const y = request.y + height > bounds.height ? Math.max(0, bounds.height - height) : request.y;
    setPlace({ x, y });
    element.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [request, bounds.width, bounds.height]);

  const run = (action: ToolbarAction) => {
    onClose();
    onAction(action);
  };
  const button = (action: ToolbarAction, label = labelWithKey(m, action)) => (
    <button
      key={action}
      type="button"
      role="menuitem"
      disabled={disabled(action, node)}
      onClick={() => run(action)}
    >
      {label}
    </button>
  );

  return (
    <div
      ref={ref}
      className="map-context-menu"
      role="menu"
      style={{ left: place.x, top: place.y }}
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onClose();
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape' || event.key === 'Tab') {
          event.preventDefault();
          onClose();
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const items = [
            ...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
          ];
          const index = items.indexOf(event.target as HTMLButtonElement);
          const step = event.key === 'ArrowDown' ? 1 : -1;
          items[(index + step + items.length) % items.length]?.focus();
        }
      }}
    >
      {(request.nodeId
        ? (node?.count ?? 1) > 1
          ? SELECTION_ITEMS
          : NODE_ITEMS
        : BACKGROUND_ITEMS
      ).map((item, index) =>
        item === '-' ? (
          <hr key={`-${index}`} />
        ) : item === 'expand-row' ? (
          <div key={item} className="menu-row" role="group" aria-label={m.menu.openLevels}>
            <span>
              {m.menu.openLevels} ({keyHint('expand-1')}
              {m.keys.upTo}9)
            </span>
            {MENU_LEVELS.map((level) => button(`expand-${level}`, String(level)))}
          </div>
        ) : (
          button(item)
        ),
      )}
    </div>
  );
}
