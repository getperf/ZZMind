import type { PositionedNode } from '../../layout/types';
import { edgePath } from '../../render/connectors';
import type { ConnectorStyle } from '../../render/profile';

interface Props {
  node: PositionedNode;
  parent: PositionedNode;
  style: ConnectorStyle;
}

export function MapEdge({ node, parent, style }: Props) {
  return <path className="edge" d={edgePath(node, parent, style)} />;
}
