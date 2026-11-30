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
  | "pod"
  | "service"
  | "loadbalancer"
  | "external"
  | "namespaces"
  | "node"
  | "stage"
  | "policy"
  | "admission"
  | "file"
  | "configmap"
  | "apiservice"
  | "logfile"
  | "journal";

/** How two parts talk to each other. Drives line colour + style. */
export type ConnectionKind =
  | "request"
  | "watch"
  | "storage"
  | "runtime"
  | "network"
  | "traffic"
  | "dns"
  | "pipeline"
  | "policy"
  | "metrics"
  | "logs";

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
export type ContainerSpec = { name: string; image: string; port?: number };

/** One "key  value" row on a card, e.g. { key: "clusterIP", value: "10.96.12.5" }. */
export type Fact = { key: string; value: string };

export type ComponentData = LearningNotes & {
  kind: ComponentKind;
  title: string;
  subtitle?: string;
  port?: string;
  /** Pod IP, shown as the card's badge (a pod has one IP shared by all its containers). */
  ip?: string;
  /** Containers drawn inside the card (pods only). */
  containers?: ContainerSpec[];
  /** Key/value rows on the card (Service type, clusterIP, ports, selector…). */
  facts?: Fact[];
  /** Labels shown as chips, e.g. "app=web". Services find pods by these. */
  labels?: string[];
  /** Pod phase shown as a coloured chip (set by a walkthrough): Pending, Running… */
  status?: string;
  /** Speech bubble above the card (set by a walkthrough): what it's doing right now. */
  callout?: string[];
  /** Optional parts (e.g. cloud-controller-manager) are drawn dashed. */
  optional?: boolean;
  emphasis?: Emphasis;
  /** Filled automatically from the edges (see withHandles). */
  handles?: HandleSpec[];
};

/**
 * Boxes that group things.
 * Machines: control-plane, worker.
 * Areas inside a machine: cp-components, node-components, pods.
 * Inside a Pods area: namespace ⊃ deployment ⊃ replicaset ⊃ pods (nesting = ownership).
 */
export type ZoneVariant =
  | "control-plane"
  | "worker"
  | "cp-components"
  | "node-components"
  | "pods"
  | "namespace"
  | "deployment"
  | "replicaset"
  | "daemonset"
  | "scheduler";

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
  /** Turning points (flow coords) for lines that need more than one turn. Overrides `lane`. */
  via?: { x: number; y: number }[];
  /** A dot moving along the line (set by a walkthrough). */
  packet?: "forward" | "reverse";
  /** Put the label just after the start ("source") or just before the end ("target") instead of the
   *  middle — for lines whose middles crowd together. */
  labelAt?: "source" | "target";
  emphasis?: Emphasis;
};

export type ComponentNodeType = Node<ComponentData, "component">;
export type ZoneNodeType = Node<ZoneData, "zone">;
export type FlowNode = ComponentNodeType | ZoneNodeType;
export type ConnectionEdgeType = Edge<ConnectionData, "connection">;

export type Selection = { type: "node" | "edge"; id: string };

/* ---------- Filters (the "Filter" dropdown) ---------- */

/** What to draw inside cards and on lines. Off = hidden, the card just gets smaller. */
export type DisplayOptions = {
  containers: boolean;
  labels: boolean;
  facts: boolean;
  lineLabels: boolean;
};

/** A part of the diagram that can be switched off: these boxes and everything inside them. */
export type SectionFilter = { id: string; label: string; rootIds: string[] };

export type FilterState = {
  display: DisplayOptions;
  hiddenSections: string[];
  hiddenKinds: ConnectionKind[];
};

/* ---------- Walkthrough (step-by-step story played on the diagram) ---------- */

export type WalkthroughStep = {
  title: string;
  text: string;
  /** Cards to light up and zoom to (zone ids are only used for zooming). */
  nodes: string[];
  /** Line ids (`source->target`) to light up and animate. */
  edges: string[];
  /** Boxes / cards this step creates: hidden (with everything inside) until this step. */
  creates?: string[];
  /** Pod status from this step on, e.g. { "pod-web-x2k4p": "Pending" }. */
  status?: Record<string, string>;
  /** Lines (from `edges`) whose moving dot travels target → source, e.g. a watch event
   *  coming FROM the API server along "controller->apiserver". */
  reverse?: string[];
  /** What to zoom to, when it should be fewer cards than `nodes` (keeps text readable). */
  zoom?: string[];
  /** Speech bubbles: what each card is doing in this step, one short line each. */
  callouts?: Record<string, string[]>;
  /** Cards that disappear AFTER this step (e.g. an evicted pod: shown as Evicted, then gone). */
  removes?: string[];
};

export type Walkthrough = {
  title: string;
  command: string;
  /** Shown before step 1 (on the empty cluster): what we'll do, and the real-world example. */
  intro?: { goal: string; example: string };
  steps: WalkthroughStep[];
  /** Cards that exist only while this walkthrough plays (hidden in the normal diagram). */
  only?: string[];
  /** Diagram cards hidden while this walkthrough plays: an `only` card takes their place
   *  (e.g. a node card with nothing requested yet, for a story on an empty cluster). */
  hides?: string[];
  /** The cluster starts EMPTY when a walkthrough plays (see FlowCanvas `workloadAreas`).
   *  These objects already exist at step 1 (e.g. the pod that will be evicted). */
  keep?: string[];
};
