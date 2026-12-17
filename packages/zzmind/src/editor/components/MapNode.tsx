import { useMessages } from '../../i18n/react';
import type { PointerEvent } from 'react';
import type { MindMapNode, NodeId } from '../../core/document';
import type { PositionedNode } from '../../layout/types';
import { nodeChrome } from '../../render/connectors';
import { estimateEm, type Detail } from '../../render/lod';
import type { ConnectorStyle, Emphasis } from '../../render/profile';

interface Props {
  node: PositionedNode;
  model: MindMapNode;
  selected: boolean;
  /** The cursor of a multi-selection, drawn with a stronger frame. */
  cursor?: boolean;
  dropTarget: boolean;
  /** Found by the search in progress. */
  searchHit?: boolean;
  /** Part of the branch being dragged. */
  dragged?: boolean;
  /** Edited inline: the textarea over it shows the text instead. */
  editing?: boolean;
  style: ConnectorStyle;
  /** Given when the node is emphasized (its own `hl` or an ancestor's): how it looks. */
  emphasis?: Emphasis | undefined;
  detail: Detail;
  onPointerDown: (event: PointerEvent<SVGGElement>, id: NodeId) => void;
  onEdit: (id: NodeId) => void;
  onFold: (id: NodeId) => void;
}

export function MapNode({
  node,
  model,
  selected,
  cursor = false,
  searchHit = false,
  dropTarget,
  dragged = false,
  editing = false,
  style,
  emphasis,
  detail,
  onPointerDown,
  onEdit,
  onFold,
}: Props) {
  const m = useMessages();
  const { textX, textAnchor, fold, underline } = nodeChrome(node, model.children.length > 0, style);
  const hl = emphasis;
  const classes = [
    'node',
    node.depth === 0 && 'root',
    // Colours come from the hue class; each part of the emphasis is a class of its own.
    hl && `highlight hue-${hl.hue}`,
    hl && hl.bold && 'hl-bold',
    hl && hl.fill && 'hl-fill',
    hl && hl.line && (underline ? 'hl-underline' : 'hl-frame'),
    hl && hl.text && 'hl-text',
    selected && 'selected',
    cursor && 'cursor',
    searchHit && 'search-hit',
    dropTarget && 'drop-target',
    dragged && 'dragged',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <g
      transform={`translate(${node.x} ${node.y})`}
      className={classes}
      data-id={node.id}
      role="button"
      aria-label={model.text}
      aria-pressed={selected}
      onPointerDown={(event) => onPointerDown(event, node.id)}
      onDoubleClick={() => onEdit(node.id)}
    >
      <title>{model.text}</title>
      <rect width={node.width} height={node.height} rx={node.depth === 0 ? 12 : 4} />
      {underline && (
        <line
          className="underline"
          x1={underline.x1}
          x2={underline.x2}
          y1={underline.y}
          y2={underline.y}
        />
      )}
      {detail === 'label' || editing ? null : detail === 'greek' ? (
        // Bars stand in for unreadable text: same lines, roughly the same lengths.
        node.lines.map((line, index) => {
          const width = Math.min(estimateEm(line) * node.fontSize, node.width - 8);
          return (
            <rect
              key={index}
              className="greek"
              x={textAnchor === 'end' ? textX - width : textX}
              y={2 + index * node.lineHeight + node.lineHeight * 0.3}
              width={width}
              height={node.lineHeight * 0.4}
            />
          );
        })
      ) : (
        <text
          x={textX}
          y={2 + Math.round(node.lineHeight * 0.8)}
          textAnchor={textAnchor}
          style={{ fontSize: node.fontSize }}
        >
          {node.lines.map((line, index) => (
            <tspan key={index} x={textX} dy={index ? node.lineHeight : 0}>
              {line || '\u200b'}
            </tspan>
          ))}
        </text>
      )}
      {fold && (
        <g
          className="fold"
          transform={`translate(${fold.x} ${fold.y})`}
          aria-label={model.fold ? m.screen.expand : m.screen.fold}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onFold(node.id);
          }}
        >
          <circle r={7} />
          <text x={0} y={4} textAnchor="middle">
            {model.fold ? '+' : '−'}
          </text>
        </g>
      )}
    </g>
  );
}
