import { useMessages } from '../../i18n/react';
import type { PointerEvent } from 'react';
import type { MindMapNode, NodeId } from '../../core/document';
import type { LayoutResult, PositionedNode } from '../../layout/types';
import { edgePath, nodeChrome } from '../../render/connectors';
import { nodeDetail, overlayLabels } from '../../render/lod';
import type { RenderProfile } from '../../render/profile';
import { dropSlot, type DropTarget } from '../model/drag-session';
import type { Camera } from '../../camera/camera';
import { MapEdge } from './MapEdge';
import { MapNode } from './MapNode';

interface Props {
  layout: LayoutResult;
  models: Map<NodeId, MindMapNode>;
  /** Nodes drawn emphasized: flagged ones and their descendants. */
  highlighted?: ReadonlySet<NodeId>;
  positions: Map<NodeId, PositionedNode>;
  profile: RenderProfile;
  camera: Camera;
  selectedId: NodeId;
  /** All selected nodes; the cursor is `selectedId`. */
  selection?: readonly NodeId[];
  /** Nodes a search found: marked, the node it shows now being the selection. */
  searchHits?: ReadonlySet<NodeId> | undefined;
  /** Drop the drag in progress would make: its parent is highlighted and a placeholder shows where. */
  drop: DropTarget | null;
  /** Dragged node; its branch is dimmed. */
  dragSourceId: NodeId | null;
  /** Node edited inline; its own text and overlay label are hidden under the textarea. */
  editingId?: NodeId | undefined;
  onNodePointerDown: (event: PointerEvent<SVGGElement>, id: NodeId) => void;
  onEdit: (id: NodeId) => void;
  onFold: (id: NodeId) => void;
}

/** Draws the laid-out map: edges, nodes at their detail level and main branch labels. */
export function MapScene({
  layout,
  models,
  highlighted,
  positions,
  profile,
  camera,
  selectedId,
  selection = [selectedId],
  searchHits,
  drop,
  dragSourceId,
  editingId,
  onNodePointerDown,
  onEdit,
  onFold,
}: Props) {
  const m = useMessages();
  const labels = overlayLabels(layout.nodes, camera, profile.camera, (node) => {
    const chrome = nodeChrome(
      node,
      (models.get(node.id)?.children.length ?? 0) > 0,
      profile.connector,
    );
    return { x: chrome.textX, anchor: chrome.textAnchor };
  });
  const labelled = new Set(labels.map((label) => label.id));
  const shownLabels = labels.filter((label) => label.id !== editingId);
  const dragged = new Set<NodeId>(dragSourceId ? [dragSourceId] : []);
  for (const node of layout.nodes) {
    if (node.parentId !== undefined && dragged.has(node.parentId)) dragged.add(node.id);
  }
  const slot = drop && dragSourceId ? dropSlot(drop, layout.nodes, dragSourceId) : null;
  const slotParent = drop ? positions.get(drop.parentId) : undefined;

  return (
    <svg className="map-canvas" aria-label={m.screen.canvas}>
      <g
        className="map-scene"
        transform={`translate(${camera.x} ${camera.y}) scale(${camera.scale})`}
      >
        {layout.nodes.map((node) => {
          const parent = node.parentId ? positions.get(node.parentId) : undefined;
          return parent ? (
            <MapEdge
              key={`edge-${node.id}`}
              node={node}
              parent={parent}
              style={profile.connector}
            />
          ) : null;
        })}
        {layout.nodes.map((node) => {
          const model = models.get(node.id);
          return model ? (
            <MapNode
              key={node.id}
              node={node}
              model={model}
              selected={selection.includes(node.id)}
              cursor={selection.length > 1 && selectedId === node.id}
              searchHit={searchHits?.has(node.id) ?? false}
              dropTarget={drop?.parentId === node.id}
              dragged={dragged.has(node.id)}
              editing={editingId === node.id}
              style={profile.connector}
              emphasis={highlighted?.has(node.id) ? profile.emphasis : undefined}
              detail={
                labelled.has(node.id) ? 'label' : nodeDetail(node, camera.scale, profile.camera)
              }
              onPointerDown={onNodePointerDown}
              onEdit={onEdit}
              onFold={onFold}
            />
          ) : null;
        })}
        {slot && slotParent && (
          <g className="drop-slot">
            <path d={edgePath(slot, slotParent, profile.connector)} />
            <rect
              x={slot.x}
              y={slot.y}
              width={slot.width}
              height={slot.height}
              rx={slot.height / 2}
            />
          </g>
        )}
      </g>
      <g className="overlay-labels" aria-hidden="true">
        {/* A label covers its node's own box, so the selection is drawn around the label. */}
        {shownLabels
          .filter((label) => selection.includes(label.id))
          .map((label) => {
            const height = profile.camera.overlayPx * 1.6;
            return (
              <rect
                key={`selected-${label.id}`}
                className={`label-selection${selection.length > 1 && label.id === selectedId ? ' cursor' : ''}`}
                x={label.left - 3}
                y={label.y - height / 2}
                width={label.width + 6}
                height={height}
                rx={3}
              />
            );
          })}
        {shownLabels.map((label) => (
          <text
            key={label.id}
            x={label.x}
            y={label.y}
            textAnchor={label.anchor}
            dominantBaseline="central"
            style={{ fontSize: profile.camera.overlayPx }}
          >
            {label.text}
          </text>
        ))}
      </g>
    </svg>
  );
}
