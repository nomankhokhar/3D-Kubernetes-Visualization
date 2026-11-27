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
  /** Optional step-by-step stories played on the diagram (one button each). */
  walkthroughs?: Walkthrough[];
  /** Areas (e.g. each node's Pods area) whose CONTENTS are emptied while a walkthrough plays, so
   *  every story starts from an empty cluster and you only see what each step creates. */
  workloadAreas?: string[];
};

/**
 * Shared canvas for every module: zoom/pan, minimap, legend,
 * hover-to-trace and click-for-details. Modules only pass data.
 */
const NO_SECTIONS: SectionFilter[] = [];
const MOVE_KEYS = ["Control", "Meta"];
const NO_WALKS: Walkthrough[] = [];
const NO_AREAS: string[] = [];

/**
 * Hidden at the start of a walkthrough: everything inside the workload areas, except what the
 * walkthrough keeps or has created so far — plus the boxes those sit in, and what sits inside them.
 */
function emptyCluster(nodes: FlowNode[], areas: string[], shown: string[]): string[] {
  if (!areas.length) return [];
  const parent = new Map(nodes.map((n) => [n.id, n.parentId]));
  const inArea = (id: string) => {
    for (let p = parent.get(id); p; p = parent.get(p)) if (areas.includes(p)) return true;
    return false;
  };
  // A shown object brings everything inside it (a DaemonSet box → its pod)…
  const inside = new Set(shown);
  for (const n of nodes) if (n.parentId && inside.has(n.parentId)) inside.add(n.id); // parents come first
  // …and the boxes around it (its namespace), but NOT its neighbours in those boxes.
  const visible = new Set(inside);
  for (const id of shown)
    for (let p = parent.get(id); p && !areas.includes(p); p = parent.get(p)) visible.add(p);
  return nodes.filter((n) => inArea(n.id) && !visible.has(n.id)).map((n) => n.id);
}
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
      data: { ...n.data, status: status?.[n.id] ?? n.data.status, callout: callouts?.[n.id] },
    };
  });
}

export function FlowCanvas({
  title,
  subtitle,
  initialNodes,
  edges,
  sections = NO_SECTIONS,
  walkthroughs = NO_WALKS,
  workloadAreas = NO_AREAS,
}: Props) {
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>(initialNodes);
  const resetLayout = useCallback(() => setNodes(initialNodes), [setNodes, initialNodes]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [filters, setFilters] = useState<FilterState>(SHOW_EVERYTHING);
  const [walkIndex, setWalkIndex] = useState(0);
  const [step, setStep] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const walkthrough = walkthroughs[walkIndex];
  const activeStep = step === null ? null : walkthrough?.steps[step];

  // Hidden right now: cards that only exist in a walkthrough that isn't playing; during a
  // walkthrough, whatever a LATER step creates and whatever an EARLIER step removed.
  // Each pod shows the latest status set by this step or an earlier one.
  const walk = useMemo(() => {
    const playingWalk = step === null ? null : walkthrough;
    // (Several walkthroughs may share an `only` card, so the playing one's cards always win.)
    const mine = new Set(playingWalk?.only ?? []);
    const otherOnly = walkthroughs.flatMap((w) => w.only ?? []).filter((id) => !mine.has(id));
    if (!playingWalk || step === null) return { hide: otherOnly, status: undefined };
    const later = playingWalk.steps.slice(step + 1).flatMap((s) => s.creates ?? []);
    // step -1 = the intro card: the empty cluster, nothing made yet.
    const removed = playingWalk.steps.slice(0, Math.max(0, step)).flatMap((s) => s.removes ?? []);
    const madeSoFar = playingWalk.steps.slice(0, step + 1).flatMap((s) => s.creates ?? []);
    const empty = emptyCluster(initialNodes, workloadAreas, [...(playingWalk.keep ?? []), ...madeSoFar]);
    const status = Object.assign({}, ...playingWalk.steps.slice(0, step + 1).map((s) => s.status ?? {}));
    const hide = [...otherOnly, ...(playingWalk.hides ?? []), ...empty, ...later, ...removed];
    return { hide, status: status as Record<string, string> };
  }, [step, walkthrough, walkthroughs, initialNodes, workloadAreas]);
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
    const notYet = walk.hide.length ? [{ id: WALK_HIDDEN, label: "", rootIds: walk.hide }] : [];
    const visible = applyFilters(
      withWalkthrough(nodes, walk.status, activeStep?.callouts),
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
          ? {
              ...e,
              data: { ...e.data, packet: reverse.has(e.id) ? ("reverse" as const) : ("forward" as const) },
            }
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
                walkthroughs={walkthroughs}
                walkIndex={walkIndex}
                onWalkIndex={setWalkIndex}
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
