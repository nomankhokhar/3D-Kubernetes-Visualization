import { component, connect, withHandles, zone } from "@/lib/flow-helpers";
import type { ConnectionEdgeType, ContainerSpec, FlowNode } from "@/lib/types";
import {
  API_SERVER,
  CLOUD_CONTROLLER,
  CONTAINERD,
  CONTROLLER_MANAGER,
  CONTROL_PLANE_ZONE,
  ETCD,
  KUBECTL,
  KUBELET,
  KUBE_PROXY,
  NODE_COMPONENTS_AREA,
  PODS_AREA,
  SCHEDULER,
  pod,
  workerZone,
} from "./components";

/*
 * LEFT → RIGHT layout
 *
 *   kubectl ──▶ ┌ Control Plane ┐ ──▶ ┌ Worker 1: [Node components] ──▶ [Pods] ┐
 *               │  etcd         │      └─────────────────────────────────────────┘
 *               │  apiserver    │ ──▶ ┌ Worker 2: [Node components] ──▶ [Pods] ┐
 *               └───────────────┘      └─────────────────────────────────────────┘
 *
 * All sizes in px. Child positions are relative to their zone / area.
 */
const CARD = 190; // default card width (see ComponentNode.module.css)
const POD = 230; // pods are wider so their containers fit (.withContainers)
const PAD = 15; // inner padding of an area

/* ---------- Worker: two areas side by side ---------- */
const AREA_Y = 52; // below the worker title
const AREA_HEIGHT = 360;
const SYSTEM_AREA = { x: 10, width: PAD + CARD + PAD }; // 220
const PODS_AREA_BOX = { x: 300, width: PAD + POD + PAD }; // 260
// Lines from node components to pods turn (and show their label) in the gap between areas.
const AREA_GAP_X = (SYSTEM_AREA.x + SYSTEM_AREA.width + PODS_AREA_BOX.x) / 2; // 265

const WORKER_SIZE = {
  width: PODS_AREA_BOX.x + PODS_AREA_BOX.width + 10, // 570
  height: AREA_Y + AREA_HEIGHT + 12, // 424
};
const WORKER_GAP = 60;
const WORKERS_HEIGHT = WORKER_SIZE.height * 2 + WORKER_GAP; // 908

/* ---------- Control plane: two columns ---------- */
// Column 1: scheduler + controller (watchers). Column 2: etcd / apiserver / ccm.
const CP_SIZE = { width: 470, height: 520 };
const CP_COL1 = 20;
const CP_COL2 = 260;
const CP_Y = (WORKERS_HEIGHT - CP_SIZE.height) / 2; // centred next to the workers
const API_Y = 230; // apiserver y inside the control plane

const WORKERS_X = CP_SIZE.width + 220; // room between CP and workers for the line lanes

/*
 * Lines into the RIGHT side of kube-apiserver each get their own spot (% down the side),
 * in the same top → bottom order as their sources, so no two lines cross.
 */
const API_IN = { w1Kubelet: 20, w1Proxy: 40, w2Kubelet: 60, w2Proxy: 80 };

/*
 * Vertical lanes (x, flow coords) between control plane and workers.
 * The outer line of each worker (top one for worker 1, bottom one for worker 2) takes the
 * lane nearer the control plane, so it passes around the inner line instead of across it.
 */
const LANE_OUTER = CP_SIZE.width + 75; // 545
const LANE_INNER = CP_SIZE.width + 155; // 625

/* ---------- Control plane ---------- */
const controlPlane: FlowNode[] = [
  component("kubectl", { x: -260, y: CP_Y + API_Y + 6 }, KUBECTL),
  zone("cp", { x: 0, y: CP_Y }, CP_SIZE, CONTROL_PLANE_ZONE),
  component("scheduler", { x: CP_COL1, y: 120 }, SCHEDULER, "cp"),
  component("controller", { x: CP_COL1, y: 340 }, CONTROLLER_MANAGER, "cp"),
  component("etcd", { x: CP_COL2, y: 70 }, ETCD, "cp"),
  component("apiserver", { x: CP_COL2, y: API_Y }, API_SERVER, "cp"),
  component("ccm", { x: CP_COL2, y: 400 }, CLOUD_CONTROLLER, "cp"),
];

const controlPlaneEdges: ConnectionEdgeType[] = [
  connect("kubectl", "apiserver", ["right", "left"], {
    kind: "request",
    label: "HTTPS :6443",
    description:
      "kubectl sends a REST request over HTTPS to port 6443. The API server checks who you are, if you're allowed, and runs admission control.",
  }),
  connect("apiserver", "etcd", ["top", "bottom"], {
    kind: "storage",
    label: "gRPC :2379",
    description:
      "The API server reads and writes cluster state in etcd. It is the ONLY part that talks to etcd, always over TLS.",
  }),
  // Scheduler enters above kubectl's line, controller below it — three separate spots.
  connect("scheduler", "apiserver", ["right", { side: "left", at: 20 }], {
    kind: "watch",
    label: "watch",
    description:
      "The scheduler watches the API server for pods with no node, then sends back a binding (pod → node).",
  }),
  connect("controller", "apiserver", ["right", { side: "left", at: 80 }], {
    kind: "watch",
    label: "watch",
    description:
      "Each controller watches objects (Deployments, ReplicaSets, Nodes…) and creates or deletes things through the API server to match the desired state.",
  }),
  connect("ccm", "apiserver", ["top", "bottom"], {
    kind: "watch",
    label: "watch",
    description:
      "On cloud clusters, the cloud-controller-manager watches Services and Nodes and talks to the cloud provider's API.",
  }),
];

/* ---------- Worker nodes (same shape, reused) ---------- */
type PodSpec = { name: string; ip: string; containers: ContainerSpec[] };

/** How one line reaches the API server: entry spot on its right side + vertical lane. */
type ApiRoute = { at: number; laneX: number };

type WorkerSpec = {
  id: string;
  name: string;
  ip: string;
  y: number;
  pods: [PodSpec, PodSpec];
  toApi: { kubelet: ApiRoute; proxy: ApiRoute };
};

function workerNode({ id, name, ip, y, pods, toApi }: WorkerSpec) {
  const ids = {
    kubelet: `${id}-kubelet`,
    proxy: `${id}-proxy`,
    runtime: `${id}-runtime`,
    pods: pods.map((p) => `${id}-${p.name}`),
    systemArea: `${id}-system`,
    podsArea: `${id}-pods`,
  };

  const gapLane = { x: WORKERS_X + AREA_GAP_X };

  const nodes: FlowNode[] = [
    zone(id, { x: WORKERS_X, y }, WORKER_SIZE, workerZone(name, ip)),

    // Area 1 (left): Kubernetes' own software on the node, top → bottom in the order it works.
    zone(
      ids.systemArea,
      { x: SYSTEM_AREA.x, y: AREA_Y },
      { width: SYSTEM_AREA.width, height: AREA_HEIGHT },
      NODE_COMPONENTS_AREA,
      id,
    ),
    component(ids.kubelet, { x: PAD, y: 45 }, KUBELET, ids.systemArea),
    component(ids.runtime, { x: PAD, y: 155 }, CONTAINERD, ids.systemArea),
    component(ids.proxy, { x: PAD, y: 265 }, KUBE_PROXY, ids.systemArea),

    // Area 2 (right): your apps.
    zone(
      ids.podsArea,
      { x: PODS_AREA_BOX.x, y: AREA_Y },
      { width: PODS_AREA_BOX.width, height: AREA_HEIGHT },
      PODS_AREA,
      id,
    ),
    component(ids.pods[0], { x: PAD, y: 45 }, pod(pods[0].name, pods[0].ip, pods[0].containers), ids.podsArea),
    component(ids.pods[1], { x: PAD, y: 175 }, pod(pods[1].name, pods[1].ip, pods[1].containers), ids.podsArea),
  ];

  const edges: ConnectionEdgeType[] = [
    connect(
      ids.kubelet,
      "apiserver",
      ["left", { side: "right", at: toApi.kubelet.at }],
      {
        kind: "watch",
        label: ":6443 + :10250",
        description:
          "Two-way. kubelet → API server (:6443): watch for pods on this node and report their status. API server → kubelet (:10250): used for kubectl logs, exec and port-forward.",
        lane: { x: toApi.kubelet.laneX },
      },
      { twoWay: true },
    ),
    connect(ids.proxy, "apiserver", ["left", { side: "right", at: toApi.proxy.at }], {
      kind: "watch",
      label: "watch",
      description:
        "kube-proxy watches Services and EndpointSlices, so it knows which pod IPs belong behind each Service IP.",
      lane: { x: toApi.proxy.laneX },
    }),
    connect(ids.kubelet, ids.runtime, ["bottom", "top"], {
      kind: "runtime",
      label: "CRI",
      description:
        "kubelet talks to containerd through the CRI socket (/run/containerd/containerd.sock): pull image, create container, start, stop.",
    }),
    // The three lines into the pods leave and arrive at different spots; their vertical
    // parts share the gap lane but cover different heights, so they never touch.
    connect(ids.runtime, ids.pods[0], [{ side: "right", at: 30 }, "left"], {
      kind: "runtime",
      label: "runs",
      description: "containerd creates the pod's containers and its shared network namespace.",
      lane: gapLane,
    }),
    connect(ids.runtime, ids.pods[1], [{ side: "right", at: 70 }, { side: "left", at: 30 }], {
      kind: "runtime",
      label: "runs",
      description: "containerd creates the pod's containers and its shared network namespace.",
      lane: gapLane,
    }),
    connect(ids.proxy, ids.pods[1], ["right", { side: "left", at: 75 }], {
      kind: "network",
      label: "iptables",
      description:
        "kube-proxy does not carry traffic. It writes iptables rules on the node so a packet sent to a Service IP is rewritten to a real pod IP.",
      lane: gapLane,
    }),
  ];

  return { nodes, edges, podIds: ids.pods };
}

const worker1 = workerNode({
  id: "w1",
  name: "node01",
  ip: "192.168.1.11",
  y: 0,
  pods: [
    { name: "web-1", ip: "10.244.1.2", containers: [{ name: "nginx", image: "nginx", port: 80 }] },
    {
      // The multi-container pod from the notes: nginx proxies to app over localhost.
      name: "web-2",
      ip: "10.244.1.3",
      containers: [
        { name: "nginx-proxy", image: "nginx", port: 80 },
        { name: "app", image: "node:18-alpine", port: 3000 },
      ],
    },
  ],
  // Top worker: kubelet is the outer (upper) line → lane nearer the control plane.
  toApi: {
    kubelet: { at: API_IN.w1Kubelet, laneX: LANE_OUTER },
    proxy: { at: API_IN.w1Proxy, laneX: LANE_INNER },
  },
});

const worker2 = workerNode({
  id: "w2",
  name: "node02",
  ip: "192.168.1.12",
  y: WORKER_SIZE.height + WORKER_GAP,
  pods: [
    { name: "web-3", ip: "10.244.2.2", containers: [{ name: "nginx", image: "nginx", port: 80 }] },
    { name: "redis", ip: "10.244.2.3", containers: [{ name: "redis", image: "redis:alpine", port: 6379 }] },
  ],
  // Bottom worker (mirror): kube-proxy is the outer (lower) line → lane nearer the control plane.
  toApi: {
    kubelet: { at: API_IN.w2Kubelet, laneX: LANE_INNER },
    proxy: { at: API_IN.w2Proxy, laneX: LANE_OUTER },
  },
});

// Pod network runs down the far right, outside both workers.
const podNetwork = connect(
  worker1.podIds[1],
  worker2.podIds[0],
  ["right", "right"],
  {
    kind: "network",
    label: "pod-to-pod · CNI",
    description:
      "Every pod can reach every other pod by IP, even on another node, with no NAT. The CNI plugin (Flannel, Calico, Weave…) builds this network. Each node gets its own pod range: node01 → 10.244.1.0/24, node02 → 10.244.2.0/24.",
    lane: { x: WORKERS_X + WORKER_SIZE.width + 50 },
  },
  { twoWay: true },
);

/* ---------- Export ---------- */
export const clusterEdges: ConnectionEdgeType[] = [
  ...controlPlaneEdges,
  ...worker1.edges,
  ...worker2.edges,
  podNetwork,
];

// Zones must come before their children in the array (React Flow rule).
// withHandles gives each card exactly the connection points its edges use.
export const clusterNodes: FlowNode[] = withHandles(
  [...controlPlane, ...worker1.nodes, ...worker2.nodes],
  clusterEdges,
);
