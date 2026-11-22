import type { Edge, Node } from "@xyflow/react";

/** Every kind of Kubernetes part we can draw. Drives colour + icon. */
export type ComponentKind =
  | "client"
  | "apiserver"
  | "etcd"
  | "scheduler"
  | "controller"
  | "cloud"
  | "kubelet"
  | "proxy"
  | "runtime"
  | "pod";

/** How two parts talk to each other. Drives line colour + style. */
export type ConnectionKind = "request" | "watch" | "storage" | "runtime" | "network";

export type Side = "top" | "right" | "bottom" | "left";

/** One connection point on a card. `at` = % along the side (0–100). */
export type HandleSpec = { id: string; side: Side; type: "source" | "target"; at: number };

/** Set by the canvas while hovering/selecting: light up related parts, fade the rest. */
export type Emphasis = "focus" | "dim";

/** Text shown in the details panel. Written in simple words. */
export type LearningNotes = {
  summary: string;
  points?: string[];
  commands?: string[];
  examTrap?: string;
};

/** A container drawn inside a pod card. */
export type ContainerSpec = { name: string; image: string; port: number };

export type ComponentData = LearningNotes & {
  kind: ComponentKind;
  title: string;
  subtitle?: string;
  port?: string;
  /** Pod IP, shown as the card's badge (a pod has one IP shared by all its containers). */
  ip?: string;
  /** Containers drawn inside the card (pods only). */
  containers?: ContainerSpec[];
  /** Optional parts (e.g. cloud-controller-manager) are drawn dashed. */
  optional?: boolean;
  emphasis?: Emphasis;
  /** Filled automatically from the edges (see withHandles). */
  handles?: HandleSpec[];
};

/** Machines (control-plane, worker) and areas inside a worker (node-components, pods). */
export type ZoneVariant = "control-plane" | "worker" | "node-components" | "pods";

export type ZoneData = LearningNotes & {
  variant: ZoneVariant;
  title: string;
  subtitle?: string;
};

export type ConnectionData = {
  kind: ConnectionKind;
  /** Short text on the line, e.g. "HTTPS :6443". */
  label: string;
  /** Longer text for the details panel. */
  description: string;
  /** Where the middle segment of the step line runs (flow coords). Keeps lines apart. */
  lane?: { x?: number; y?: number };
  emphasis?: Emphasis;
};

export type ComponentNodeType = Node<ComponentData, "component">;
export type ZoneNodeType = Node<ZoneData, "zone">;
export type FlowNode = ComponentNodeType | ZoneNodeType;
export type ConnectionEdgeType = Edge<ConnectionData, "connection">;

export type Selection = { type: "node" | "edge"; id: string };
