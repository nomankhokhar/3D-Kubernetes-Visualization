"use client";

import { useCallback, useMemo, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  useNodesState,
  type EdgeMouseHandler,
  type NodeMouseHandler,
} from "@xyflow/react";
import "@xyflow/react/style.css";

import {
  applyEmphasis,
  neighbourhoodOfEdge,
  neighbourhoodOfNode,
  type Neighbourhood,
} from "@/lib/flow-helpers";
import { getDetails } from "@/lib/details";
import { KIND_THEME } from "@/lib/theme";
import type { ConnectionEdgeType, FlowNode, Selection } from "@/lib/types";
import { edgeTypes, nodeTypes } from "./registry";
import { DetailsPanel } from "./DetailsPanel";
import { Legend } from "./Legend";
import styles from "./FlowCanvas.module.css";

type Props = {
  title: string;
  subtitle?: string;
  initialNodes: FlowNode[];
  edges: ConnectionEdgeType[];
};

/**
 * Shared canvas for every module: zoom/pan, minimap, legend,
 * hover-to-trace and click-for-details. Modules only pass data.
 */
export function FlowCanvas({ title, subtitle, initialNodes, edges }: Props) {
  const [nodes, , onNodesChange] = useNodesState<FlowNode>(initialNodes);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);

  // Hover wins over selection, so you can still explore while the panel is open.
  const focus = useMemo((): Neighbourhood | null => {
    if (hoveredId) return neighbourhoodOfNode(hoveredId, edges);
    if (selection?.type === "node") return neighbourhoodOfNode(selection.id, edges);
    const edge = selection && edges.find((e) => e.id === selection.id);
    return edge ? neighbourhoodOfEdge(edge) : null;
  }, [hoveredId, selection, edges]);

  const view = useMemo(
    () => applyEmphasis(nodes, edges, focus, selection?.type === "edge" ? selection.id : null),
    [nodes, edges, focus, selection],
  );

  const details = useMemo(() => getDetails(selection, nodes, edges), [selection, nodes, edges]);

  const onNodeMouseEnter: NodeMouseHandler<FlowNode> = useCallback(
    (_, node) => node.type === "component" && setHoveredId(node.id),
    [],
  );
  const onNodeMouseLeave = useCallback(() => setHoveredId(null), []);
  const onNodeClick: NodeMouseHandler<FlowNode> = useCallback(
    (_, node) => setSelection({ type: "node", id: node.id }),
    [],
  );
  const onEdgeClick: EdgeMouseHandler<ConnectionEdgeType> = useCallback(
    (_, edge) => setSelection({ type: "edge", id: edge.id }),
    [],
  );
  const clearSelection = useCallback(() => setSelection(null), []);

  return (
    <div className={styles.canvas}>
      <ReactFlow<FlowNode, ConnectionEdgeType>
        nodes={view.nodes}
        edges={view.edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onNodeMouseEnter={onNodeMouseEnter}
        onNodeMouseLeave={onNodeMouseLeave}
        onNodeClick={onNodeClick}
        onEdgeClick={onEdgeClick}
        onPaneClick={clearSelection}
        nodesConnectable={false}
        fitView
        fitViewOptions={{ padding: 0.04 }}
        minZoom={0.2}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} />
        <Panel position="top-left">
          <Legend title={title} subtitle={subtitle} />
        </Panel>
        <Controls showInteractive={false} />
        <MiniMap<FlowNode>
          style={{ width: 150, height: 100 }}
          pannable
          zoomable
          nodeColor={(n) => (n.type === "component" ? KIND_THEME[n.data.kind].color : "transparent")}
          nodeStrokeColor={(n) => (n.type === "zone" ? "#334155" : "transparent")}
        />
      </ReactFlow>
      {details && <DetailsPanel details={details} onClose={clearSelection} />}
    </div>
  );
}
