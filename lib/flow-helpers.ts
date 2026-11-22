import { MarkerType, type XYPosition } from "@xyflow/react";
import { CONNECTION_THEME } from "./theme";
import type {
  ComponentData,
  ComponentNodeType,
  ConnectionData,
  ConnectionEdgeType,
  Emphasis,
  FlowNode,
  HandleSpec,
  Side,
  ZoneData,
  ZoneNodeType,
} from "./types";

/**
 * Where a line touches a card: a side, or a side + % along it.
 * Giving each line its own spot stops lines from sharing a path.
 */
export type Anchor = Side | { side: Side; at: number };

const toSpot = (a: Anchor) => (typeof a === "string" ? { side: a, at: 50 } : a);

export const handleId = (side: Side, type: HandleSpec["type"], at: number) =>
  `${side}-${type === "source" ? "out" : "in"}-${at}`;

/** A component card. Give `parentId` to place it inside a zone (position is then relative). */
export function component(
  id: string,
  position: XYPosition,
  data: ComponentData,
  parentId?: string,
): ComponentNodeType {
  return {
    id,
    type: "component",
    position,
    data,
    ...(parentId && { parentId, extent: "parent" as const }),
  };
}

/** A box that groups components (Control Plane, Worker Node). Zones can nest via `parentId`. */
export function zone(
  id: string,
  position: XYPosition,
  size: { width: number; height: number },
  data: ZoneData,
  parentId?: string,
): ZoneNodeType {
  return {
    id,
    type: "zone",
    position,
    data,
    style: size,
    selectable: true,
    ...(parentId && { parentId, extent: "parent" as const }),
  };
}

type ConnectOptions = {
  /** Arrow head at both ends (both sides start the conversation). */
  twoWay?: boolean;
};

/** An arrow from `source` to `target`. `anchors` = where it leaves / where it arrives. */
export function connect(
  source: string,
  target: string,
  anchors: [from: Anchor, to: Anchor],
  data: ConnectionData,
  { twoWay = false }: ConnectOptions = {},
): ConnectionEdgeType {
  const from = toSpot(anchors[0]);
  const to = toSpot(anchors[1]);
  const { color } = CONNECTION_THEME[data.kind];
  const marker = { type: MarkerType.ArrowClosed, color, width: 16, height: 16 };
  return {
    id: `${source}->${target}`,
    source,
    target,
    sourceHandle: handleId(from.side, "source", from.at),
    targetHandle: handleId(to.side, "target", to.at),
    type: "connection",
    animated: data.kind === "request",
    markerEnd: marker,
    ...(twoWay && { markerStart: marker }),
    data,
  };
}

/** Parses a handle id made by `handleId` back into a HandleSpec. */
function parseHandle(id: string): HandleSpec {
  const [side, dir, at] = id.split("-");
  return { id, side: side as Side, type: dir === "out" ? "source" : "target", at: Number(at) };
}

/**
 * Gives every card exactly the connection points its edges use.
 * Edges are the single source of truth — data files never list handles by hand.
 */
export function withHandles(nodes: FlowNode[], edges: ConnectionEdgeType[]): FlowNode[] {
  const byNode = new Map<string, Map<string, HandleSpec>>();
  const add = (nodeId: string, handle?: string | null) => {
    if (!handle) return;
    const list = byNode.get(nodeId) ?? new Map<string, HandleSpec>();
    list.set(handle, parseHandle(handle));
    byNode.set(nodeId, list);
  };
  for (const e of edges) {
    add(e.source, e.sourceHandle);
    add(e.target, e.targetHandle);
  }
  return nodes.map((n): FlowNode =>
    n.type === "component"
      ? { ...n, data: { ...n.data, handles: [...(byNode.get(n.id)?.values() ?? [])] } }
      : n,
  );
}

export type Neighbourhood = { nodes: Set<string>; edges: Set<string> };

/** A node, the edges touching it and the nodes on the other end. */
export function neighbourhoodOfNode(id: string, edges: ConnectionEdgeType[]): Neighbourhood {
  const nodes = new Set([id]);
  const edgeIds = new Set<string>();
  for (const e of edges) {
    if (e.source === id || e.target === id) {
      edgeIds.add(e.id);
      nodes.add(e.source);
      nodes.add(e.target);
    }
  }
  return { nodes, edges: edgeIds };
}

export function neighbourhoodOfEdge(edge: ConnectionEdgeType): Neighbourhood {
  return { nodes: new Set([edge.source, edge.target]), edges: new Set([edge.id]) };
}

const emphasisFor = (id: string, set: Set<string> | undefined): Emphasis | undefined =>
  set ? (set.has(id) ? "focus" : "dim") : undefined;

/** Returns copies of nodes/edges with `emphasis` set. Zones are never dimmed. */
export function applyEmphasis(
  nodes: FlowNode[],
  edges: ConnectionEdgeType[],
  focus: Neighbourhood | null,
  selectedEdgeId: string | null,
) {
  return {
    nodes: nodes.map((n): FlowNode =>
      n.type === "component"
        ? { ...n, data: { ...n.data, emphasis: emphasisFor(n.id, focus?.nodes) } }
        : n,
    ),
    edges: edges.map(
      (e): ConnectionEdgeType => ({
        ...e,
        selected: e.id === selectedEdgeId,
        data: e.data && { ...e.data, emphasis: emphasisFor(e.id, focus?.edges) },
      }),
    ),
  };
}
