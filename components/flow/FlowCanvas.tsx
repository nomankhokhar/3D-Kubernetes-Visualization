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
import { applyFilters, SHOW_EVERYTHING } from "@/lib/filters";
import { useHeldKey } from "@/lib/hooks/use-held-key";
import { KIND_THEME } from "@/lib/theme";
import type {
  ConnectionEdgeType,
  ConnectionKind,
  FilterState,
  FlowNode,
  SectionFilter,
  Selection,
  Walkthrough,
} from "@/lib/types";
import { edgeTypes, nodeTypes } from "./registry";
import { DetailsModal } from "./DetailsModal";
import { DisplayContext } from "./display-context";
import { FilterMenu } from "./FilterMenu";
import { WalkthroughPlayer } from "./WalkthroughPlayer";
import { Legend } from "./Legend";
import { ResetLayoutButton } from "./ResetLayoutButton";
import { FIT_VIEW } from "./fit-view";
import styles from "./FlowCanvas.module.css";

type Props = {
  title: string;
  subtitle?: string;
  initialNodes: FlowNode[];
  edges: ConnectionEdgeType[];
  /** Parts that the Filter dropdown can switch off. */
  sections?: SectionFilter[];
  /** Optional step-by-step story played on the diagram. */
  walkthrough?: Walkthrough;
};

/**
 * Shared canvas for every module: zoom/pan, minimap, legend,
 * hover-to-trace and click-for-details. Modules only pass data.
 */
const NO_SECTIONS: SectionFilter[] = [];
const MOVE_KEYS = ["Control", "Meta"];
const WALK_HIDDEN = "__walkthrough-not-yet";

/**
 * Copies nodes with walkthrough extras: status chips (Pending / Running) and this step's speech
 * bubbles. Cards with a bubble are raised so the bubble draws over their neighbours.
 */
function withWalkthrough(
  nodes: FlowNode[],
  status?: Record<string, string>,
  callouts?: Record<string, string[]>,
): FlowNode[] {
  if (!status && !callouts) return nodes;
  return nodes.map((n) => {
    if (n.type !== "component" || (!status?.[n.id] && !callouts?.[n.id])) return n;
    return {
      ...n,
      ...(callouts?.[n.id] && { zIndex: 2000 }),
      data: { ...n.data, status: status?.[n.id], callout: callouts?.[n.id] },
    };
  });
}

export function FlowCanvas({
  title,
  subtitle,
  initialNodes,
  edges,
  sections = NO_SECTIONS,
  walkthrough,
}: Props) {
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>(initialNodes);
  const resetLayout = useCallback(() => setNodes(initialNodes), [setNodes, initialNodes]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [filters, setFilters] = useState<FilterState>(SHOW_EVERYTHING);
  const [step, setStep] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const activeStep = step === null ? null : walkthrough?.steps[step];

  // Walkthrough builds things up from scratch: whatever a LATER step creates is hidden for now,
  // and each pod shows the latest status set by this step or an earlier one.
  const walk = useMemo(() => {
    if (step === null || !walkthrough) return null;
    const later = walkthrough.steps.slice(step + 1).flatMap((s) => s.creates ?? []);
    const status = Object.assign({}, ...walkthrough.steps.slice(0, step + 1).map((s) => s.status ?? {}));
    return { later, status: status as Record<string, string> };
  }, [step, walkthrough]);
  // Boxes are locked. Hold Ctrl (or ⌘ on Mac) to drag them; their lines follow.
  const unlocked = useHeldKey(MOVE_KEYS);

  // Hover wins over selection, so you can still explore while the panel is open.
  // A playing walkthrough step wins, then hover, then the clicked part.
  const focus = useMemo((): Neighbourhood | null => {
    if (activeStep) return { nodes: new Set(activeStep.nodes), edges: new Set(activeStep.edges) };
    if (hoveredId) return neighbourhoodOfNode(hoveredId, edges);
    if (selection?.type === "node") return neighbourhoodOfNode(selection.id, edges);
    const edge = selection && edges.find((e) => e.id === selection.id);
    return edge ? neighbourhoodOfEdge(edge) : null;
  }, [activeStep, hoveredId, selection, edges]);

  // Filter first (hide switched-off parts and lines), then light up what's hovered / selected.
  const view = useMemo(() => {
    const notYet = walk?.later.length ? [{ id: WALK_HIDDEN, label: "", rootIds: walk.later }] : [];
    const visible = applyFilters(
      withWalkthrough(nodes, walk?.status, activeStep?.callouts),
      edges,
      notYet.length ? { ...filters, hiddenSections: [...filters.hiddenSections, WALK_HIDDEN] } : filters,
      [...sections, ...notYet],
    );
    const lit = applyEmphasis(
      visible.nodes,
      visible.edges,
      focus,
      selection?.type === "edge" ? selection.id : null,
    );
    if (!activeStep) return lit;
    // During a walkthrough, the step's lines carry a moving dot in the message's direction.
    const moving = new Set(activeStep.edges);
    const reverse = new Set(activeStep.reverse ?? []);
    return {
      ...lit,
      edges: lit.edges.map((e) =>
        moving.has(e.id) && e.data
          ? { ...e, data: { ...e.data, packet: reverse.has(e.id) ? ("reverse" as const) : ("forward" as const) } }
          : e,
      ),
    };
  }, [nodes, edges, filters, sections, focus, selection, activeStep, walk]);

  // Legend explains only the line kinds this diagram uses, in first-seen order.
  const kinds = useMemo(
    () => [...new Set(edges.flatMap((e) => (e.data ? [e.data.kind] : [])))] as ConnectionKind[],
    [edges],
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
    <DisplayContext.Provider value={filters.display}>
      <div className={`${styles.canvas} ${unlocked ? styles.unlocked : ""}`}>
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
          nodesDraggable={unlocked}
          fitView
          fitViewOptions={FIT_VIEW}
          minZoom={0.2}
        >
          <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} />
          <Panel position="top-left">
            <Legend title={title} subtitle={subtitle} kinds={kinds} />
          </Panel>
          <Panel position="top-center">
            <FilterMenu value={filters} onChange={setFilters} sections={sections} kinds={kinds} />
          </Panel>
          {walkthrough && (
            <Panel position="bottom-center">
              <WalkthroughPlayer
                walkthrough={walkthrough}
                step={step}
                playing={playing}
                onStep={setStep}
                onPlaying={setPlaying}
              />
            </Panel>
          )}
          <Controls position="top-right" showInteractive={false}>
            <ResetLayoutButton onReset={resetLayout} />
          </Controls>
          <MiniMap<FlowNode>
            style={{ width: 150, height: 100 }}
            pannable
            zoomable
            nodeColor={(n) => (n.type === "component" ? KIND_THEME[n.data.kind].color : "transparent")}
            nodeStrokeColor={(n) => (n.type === "zone" ? "#334155" : "transparent")}
          />
        </ReactFlow>
        {details && <DetailsModal details={details} onClose={clearSelection} />}
      </div>
    </DisplayContext.Provider>
  );
}
