import { component, connect, withHandles, zone } from "@/lib/flow-helpers";
import type { ComponentData, ConnectionEdgeType, ContainerSpec, FlowNode, SectionFilter } from "@/lib/types";
import {
  API_SERVER,
  CLOUD_CONTROLLER,
  CONTAINERD,
  CONTROLLER_MANAGER,
  CONTROL_PLANE_ZONE,
  CP_COMPONENTS_AREA,
  CP_PODS_AREA,
  ETCD,
  KUBECTL,
  KUBELET,
  KUBE_PROXY,
  NODE_COMPONENTS_AREA,
  PODS_AREA,
  SCHEDULER,
  workerZone,
} from "./components";
import {
  BROWSER,
  CLOUD_LB,
  EXTERNAL_DB,
  NAMESPACE_LIST,
  deployment,
  nakedPod,
  namespace,
  replicaPod,
  replicaSet,
  service,
  type WorkloadInput,
} from "./workload-parts";

/*
 * ONE diagram, LEFT → RIGHT. Zoom in for detail.
 *
 *            ┌ Control Plane ───────────┐       ┌ Worker node01 ──────────────────────────────────────────┐
 * kubectl ─▶ │ [Control plane components]│ ◀──▶  │ [Node components]  [Pods                              ] │ ◀─┐
 *            │ [Pods                    ]│       │                     ┌ Namespace frontend ─────────────┐ │   │
 *            │  ns kube-system: CoreDNS  │       │                     │ ┌ Deployment ┐                   │ │  user
 *            └───────────────────────────┘       │                     │ │┌ RS ──────┐│ ◀── [Service]    │ │   │
 *                                                │                     │ ││ pod  pod ││                   │ │   │
 *                                                └─────────────────────┴─┴┴──────────┴┴───────────────────┴─┘   │
 *                                                ┌ Worker node02 … (same shape) ────────────────────────────┐ ◀─┘
 *
 * Boxes inside boxes = who owns what: Namespace ⊃ Deployment ⊃ ReplicaSet ⊃ Pods.
 * A Deployment / ReplicaSet / Service is ONE object in etcd; it's drawn on every node that
 * runs its pods (and says "x of N here"), so you can see each node's full picture.
 * Card heights were measured in the browser.
 */
const CARD = 190;
const WIDE = 230; // pods and services (.wide)
const PAD = 15;
const ZONE_HEAD = 52; // control plane / worker title + subtitle
const AREA_TOP = 45; // first child inside an area (one-line header)
const BOX_TOP = 40; // first child inside a namespace / deployment / replicaset box
const POD_GAP = 20;
// Pod card height: head + container rows + label-chip rows (measured).
const POD_BASE_H = 62;
const CONTAINER_H = 49;
const LABEL_ROW_H = 24;
const factCardH = (facts: number) => 75 + 17 * facts; // service card
const RS_W = PAD + WIDE + PAD; // 260
const DEP_W = PAD + RS_W + PAD; // 290
const SVC_GAP = 110; // between the Deployment box and the Service: room for the Service → pod lines
const NS_W = PAD + DEP_W + SVC_GAP + WIDE + PAD; // 660
const PODS_AREA_W = PAD + NS_W + PAD; // 690

type XY = { x: number; y: number };
const add = (a: XY, b: XY): XY => ({ x: a.x + b.x, y: a.y + b.y });
/** Handle spot (% along a side) that lines up with y, so the line runs straight. */
const spotFor = (y: number, top: number, height: number) =>
  Math.min(90, Math.max(10, Math.round(((y - top) / height) * 100)));

/* ======================= Workloads ======================= */

const WEB: WorkloadInput = {
  name: "web",
  replicas: 3,
  selector: "app=web",
  image: "nginx:1.27",
  hash: "7d9f8c",
};
const REDIS: WorkloadInput = {
  name: "redis",
  replicas: 1,
  selector: "app=redis",
  image: "redis:7-alpine",
  hash: "5c6b9d",
};
const COREDNS: WorkloadInput = {
  name: "coredns",
  replicas: 2,
  selector: "k8s-app=kube-dns",
  image: "registry.k8s.io/coredns",
  hash: "6f9c8b",
};

const NAMESPACE_NOTES = {
  frontend: "The web tier: the web Deployment and the NodePort Service users hit.",
  backend: "The data tier. Web pods in frontend reach redis here by its DNS name redis.backend.",
  "kube-system": "Kubernetes' own parts: CoreDNS, kube-proxy and the control plane static pods.",
  default:
    "Where things go when you don't give -n. Here: a bare nginx pod made with kubectl run, behind a LoadBalancer Service.",
} as const;
type Ns = keyof typeof NAMESPACE_NOTES;
const nsData = (name: Ns) =>
  namespace({
    name,
    summary: NAMESPACE_NOTES[name],
    points: [
      "A namespace isn't tied to a node — the same namespace shows up on every node that runs its pods.",
    ],
  });

type PodSpec = { id: string; data: ComponentData };

const podH = (p: PodSpec) =>
  POD_BASE_H + CONTAINER_H * (p.data.containers?.length ?? 0) + LABEL_ROW_H * (p.data.labels?.length ?? 0);

function podOf(
  w: WorkloadInput,
  suffix: string,
  ip: string,
  node: string,
  containers: ContainerSpec[],
): PodSpec {
  const rsName = `${w.name}-${w.hash}`;
  return {
    id: `pod-${w.name}-${suffix}`,
    data: replicaPod({
      name: `${rsName}-${suffix}`,
      ip,
      node,
      owner: rsName,
      containers,
      labels: [w.selector, `pod-template-hash=${w.hash}`],
    }),
  };
}

// The multi-container pod from the notes: nginx-proxy takes the request on :8080 and
// forwards it to app on localhost:3000 (same pod = same network).
const WEB_C: ContainerSpec[] = [
  { name: "nginx-proxy", image: "nginx:1.27", port: 8080 },
  { name: "app", image: "node:18-alpine", port: 3000 },
];
const REDIS_C: ContainerSpec[] = [{ name: "redis", image: "redis:7-alpine", port: 6379 }];
const COREDNS_C: ContainerSpec[] = [{ name: "coredns", image: "registry.k8s.io/coredns", port: 53 }];

const PODS = {
  webA: podOf(WEB, "x2k4p", "10.244.1.2", "node01", WEB_C),
  webB: podOf(WEB, "r5t7w", "10.244.1.4", "node01", WEB_C),
  webC: podOf(WEB, "m8q1z", "10.244.2.2", "node02", WEB_C),
  redis: podOf(REDIS, "q7w2e", "10.244.2.3", "node02", REDIS_C),
  dnsA: podOf(COREDNS, "a1b2c", "10.244.0.2", "controlplane", COREDNS_C),
  dnsB: podOf(COREDNS, "d3e4f", "10.244.0.3", "controlplane", COREDNS_C),
  // Made with `kubectl run nginx --image=nginx` — no Deployment, no ReplicaSet.
  nginx: {
    id: "pod-nginx",
    data: nakedPod({
      name: "nginx",
      ip: "10.244.1.6",
      node: "node01",
      containers: [{ name: "nginx", image: "nginx", port: 80 }],
      labels: ["run=nginx"],
    }),
  },
};

const SERVICES = {
  web: service({
    name: "web-svc",
    ns: "frontend",
    type: "NodePort",
    clusterIP: "10.96.12.5",
    port: "80",
    targetPort: "8080", // nginx-proxy listens on 8080: port and targetPort differ
    nodePort: "30080",
    selector: "app=web",
    endpoints: ["10.244.1.2:8080", "10.244.1.4:8080", "10.244.2.2:8080"],
  }),
  redis: service({
    name: "redis",
    ns: "backend",
    type: "ClusterIP",
    clusterIP: "10.96.40.7",
    port: "6379",
    targetPort: "6379",
    selector: "app=redis",
    endpoints: ["10.244.2.3:6379"],
  }),
  // DNS alias to a database outside the cluster: no selector, no pods.
  externalDb: service({
    name: "payments-db",
    ns: "backend",
    type: "ExternalName",
    externalName: "db.example.com",
  }),
  lb: service({
    name: "nginx-lb",
    ns: "default",
    type: "LoadBalancer",
    clusterIP: "10.96.88.20",
    externalIP: "203.0.113.10",
    port: "80",
    targetPort: "80",
    nodePort: "31000",
    selector: "run=nginx",
    endpoints: ["10.244.1.6:80"],
  }),
  dns: {
    ...service({
      name: "kube-dns",
      ns: "kube-system",
      type: "ClusterIP",
      clusterIP: "10.96.0.10",
      port: "53/UDP",
      targetPort: "53",
      selector: "k8s-app=kube-dns",
      endpoints: ["10.244.0.2:53", "10.244.0.3:53"],
    }),
    summary:
      "The cluster's phone book. Every pod's /etc/resolv.conf points to 10.96.0.10. CoreDNS answers 'what is the IP of redis.backend?' with that Service's ClusterIP.",
  },
};

/* ======================= Namespace box ======================= */

/**
 * One app in one namespace on one node: its pods, the Service in front of them, and
 * (when `w` is set) the Deployment ⊃ ReplicaSet that own them. `extra` = another Service in
 * the same namespace that has no pods here (e.g. ExternalName), drawn under the first one.
 */
type App = {
  ns: Ns;
  w?: WorkloadInput;
  svc: ComponentData;
  /** targetPort, shown on the Service → pod lines */
  port: number;
  pods: PodSpec[];
  extra?: ComponentData;
};

/**
 * Namespace box:  [Deployment ⊃ ReplicaSet ⊃ pods]  ◀── [Service]
 * The Service sits to the right; its lines go into the RIGHT side of each pod.
 */
function namespaceLayout(app: App) {
  const n = app.pods.length;
  const heights = app.pods.map(podH);
  const podsH = heights.reduce((a, h) => a + h, 0) + POD_GAP * (n - 1);
  const rsH = BOX_TOP + podsH + PAD;
  const depH = BOX_TOP + rsH + PAD;
  const podsTop = app.w ? BOX_TOP * 3 : BOX_TOP; // namespace → (deployment → replicaset →) first pod
  const podTops = heights.map((_, i) => heights.slice(0, i).reduce((a, h) => a + h + POD_GAP, 0));
  const podCentre = (i: number) => podsTop + podTops[i] + heights[i] / 2;
  const groupBottom = app.w ? BOX_TOP + depH : podsTop + podsH;
  const svcH = factCardH(app.svc.facts?.length ?? 0);
  const svcPos = {
    x: PAD + DEP_W + SVC_GAP,
    y: Math.max(BOX_TOP, (podCentre(0) + podCentre(n - 1)) / 2 - svcH / 2),
  };
  const extraH = app.extra ? factCardH(app.extra.facts?.length ?? 0) : 0;
  const extraPos = { x: svcPos.x, y: svcPos.y + svcH + 30 };
  const bottom = Math.max(groupBottom, svcPos.y + svcH, app.extra ? extraPos.y + extraH : 0);
  const size = { width: NS_W, height: bottom + PAD };
  return { n, rsH, depH, podTops, podCentre, svcH, svcPos, extraH, extraPos, size };
}

function namespaceBox(id: string, parentId: string, pos: XY, abs: XY, app: App) {
  const { n, rsH, depH, podTops, podCentre, svcH, svcPos, extraH, extraPos, size } = namespaceLayout(app);
  const ids = { dep: `${id}-deploy`, rs: `${id}-rs`, svc: `${id}-svc`, extra: `${id}-svc2` };
  const podParent = app.w ? ids.rs : id;

  const nodes: FlowNode[] = [
    zone(id, pos, size, nsData(app.ns), parentId),
    ...(app.w
      ? [
          zone(ids.dep, { x: PAD, y: BOX_TOP }, { width: DEP_W, height: depH }, deployment(app.w), id),
          zone(ids.rs, { x: PAD, y: BOX_TOP }, { width: RS_W, height: rsH }, replicaSet(app.w, n), ids.dep),
        ]
      : []),
    ...app.pods.map((p, i) => component(p.id, { x: PAD, y: BOX_TOP + podTops[i] }, p.data, podParent)),
    component(ids.svc, svcPos, app.svc, id),
    ...(app.extra ? [component(ids.extra, extraPos, app.extra, id)] : []),
  ];

  // Service → each pod. One pod: a straight line. Two pods: one goes up, one goes down,
  // turning in the gap between the Deployment box and the Service.
  const laneX = abs.x + PAD + DEP_W + 35;
  const selector = app.svc.facts?.find((f) => f.key === "selector")?.value;
  const edges = app.pods.map((p, i) =>
    connect(
      ids.svc,
      p.id,
      [
        { side: "left", at: n === 1 ? spotFor(podCentre(0), svcPos.y, svcH) : i === 0 ? 30 : 70 },
        { side: "right", at: 50 },
      ],
      {
        kind: "traffic",
        label: `→ :${app.port}`,
        description: `${app.svc.title} picks a ready pod whose labels match ${selector} and forwards to targetPort ${app.port} on ${p.data.ip}. It spreads traffic across ALL matching pods (its endpoints), on every node.`,
        ...(n > 1 && { lane: { x: laneX } }),
      },
    ),
  );

  return {
    nodes,
    edges,
    size,
    ids,
    svcAbs: { ...add(abs, svcPos), h: svcH },
    extraAbs: { ...add(abs, extraPos), h: extraH },
  };
}

/** A "Pods" area holding namespace boxes, stacked top → bottom. */
function podsArea(id: string, parentId: string, pos: XY, abs: XY, apps: App[], data = PODS_AREA) {
  const nodes: FlowNode[] = [];
  const edges: ConnectionEdgeType[] = [];
  const boxes: ReturnType<typeof namespaceBox>[] = [];
  let y = AREA_TOP;
  for (const app of apps) {
    const box = namespaceBox(`${id}-ns-${app.ns}`, id, { x: PAD, y }, add(abs, { x: PAD, y }), app);
    nodes.push(...box.nodes);
    edges.push(...box.edges);
    boxes.push(box);
    y += box.size.height + PAD;
  }
  const size = { width: PODS_AREA_W, height: y };
  return { nodes: [zone(id, pos, size, data, parentId), ...nodes], edges, size, boxes };
}

/* ======================= Worker nodes ======================= */

const WORKER_GAP = 60;
const SYSTEM_AREA = { x: 10, width: PAD + CARD + PAD }; // 220
const PODS_AREA_X = 340;
const WORKER_W = PODS_AREA_X + PODS_AREA_W + 10; // 1040
// Lanes in the gap between the two areas (x inside the worker). Lines to lower pods turn
// nearer the left, so they pass around the ones above instead of sharing a stretch.
const PROXY_LANE = 255;
const RUNS_LANES = [315, 300, 285];

type ApiRoute = { at: number; laneX: number };
type WorkerSpec = {
  id: string;
  name: string;
  ip: string;
  pos: XY;
  apps: App[];
  toApi: { kubelet: ApiRoute; proxy: ApiRoute };
};

function workerNode({ id, name, ip, pos, apps, toApi }: WorkerSpec) {
  const ids = { kubelet: `${id}-kubelet`, proxy: `${id}-proxy`, runtime: `${id}-runtime` };
  const systemId = `${id}-system`;
  const pods = podsArea(
    `${id}-pods`,
    id,
    { x: PODS_AREA_X, y: ZONE_HEAD },
    add(pos, { x: PODS_AREA_X, y: ZONE_HEAD }),
    apps,
  );
  const areaH = Math.max(pods.size.height, 345);
  const size = { width: WORKER_W, height: ZONE_HEAD + areaH + 12 };
  const podList = apps.flatMap((a) => a.pods);

  const nodes: FlowNode[] = [
    zone(id, pos, size, workerZone(name, ip)),
    // Left area: Kubernetes' own software on the node, top → bottom in the order it works.
    zone(
      systemId,
      { x: SYSTEM_AREA.x, y: ZONE_HEAD },
      { width: SYSTEM_AREA.width, height: areaH },
      NODE_COMPONENTS_AREA,
      id,
    ),
    component(ids.kubelet, { x: PAD, y: 45 }, KUBELET, systemId),
    component(ids.runtime, { x: PAD, y: 155 }, CONTAINERD, systemId),
    component(ids.proxy, { x: PAD, y: 265 }, KUBE_PROXY, systemId),
    // Right area: the pods on this node, in their namespace / Deployment / ReplicaSet boxes.
    ...pods.nodes,
  ];

  const runs = (pod: PodSpec, fromAt: number, toAt: number, laneX: number) =>
    connect(
      ids.runtime,
      pod.id,
      [
        { side: "right", at: fromAt },
        { side: "left", at: toAt },
      ],
      {
        kind: "runtime",
        label: "runs",
        description: "containerd creates the pod's containers and its shared network namespace.",
        lane: { x: pos.x + laneX },
        labelAt: "target", // the lanes are close together; label each line next to its pod
      },
    );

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
    // containerd runs every pod on this node: one line each, from its own spot and lane.
    ...podList.map((p, i) =>
      runs(
        p,
        Math.round(30 + (40 * i) / Math.max(1, podList.length - 1)),
        i === 0 ? 50 : 20,
        podList.length === 2 ? RUNS_LANES[i * 2] : RUNS_LANES[i],
      ),
    ),
    connect(ids.proxy, podList[1].id, ["right", { side: "left", at: 85 }], {
      kind: "network",
      label: "iptables",
      description:
        "kube-proxy does not carry traffic. It writes iptables rules on the node so a packet sent to a Service IP (like 10.96.12.5) is rewritten to a real pod IP.",
      lane: { x: pos.x + PROXY_LANE },
    }),
    ...pods.edges,
  ];

  return { nodes, edges, size, boxes: pods.boxes };
}

/* ======================= Control plane ======================= */

const COMP_AREA = { x: 10, y: ZONE_HEAD, height: 655 }; // + room for the Namespaces card
const CP_PODS_Y = COMP_AREA.y + COMP_AREA.height + PAD;
const CP_W = 10 + PODS_AREA_W + 10; // 710
const COL1 = PAD; // watchers
const COL2 = PAD + CARD + 50; // etcd / apiserver / ccm
const API_REL = { x: COL2, y: 205 };

const WORKERS_X = CP_W + 220; // room between control plane and workers for the API lanes

/*
 * Lines into the RIGHT side of kube-apiserver each get their own spot, top → bottom in the
 * same order as their sources. The outer line of each worker takes the lane nearer the
 * control plane, so it passes around the inner line instead of across it.
 */
const API_IN = { w1Kubelet: 20, w1Proxy: 40, w2Kubelet: 60, w2Proxy: 80 };
const LANE_OUTER = CP_W + 75;
const LANE_INNER = CP_W + 155;

const worker1 = workerNode({
  id: "w1",
  name: "node01",
  ip: "192.168.1.11",
  pos: { x: WORKERS_X, y: 0 },
  apps: [
    { ns: "frontend", w: WEB, svc: SERVICES.web, port: 8080, pods: [PODS.webA, PODS.webB] },
    { ns: "default", svc: SERVICES.lb, port: 80, pods: [PODS.nginx] },
  ],
  toApi: {
    kubelet: { at: API_IN.w1Kubelet, laneX: LANE_OUTER },
    proxy: { at: API_IN.w1Proxy, laneX: LANE_INNER },
  },
});

const worker2 = workerNode({
  id: "w2",
  name: "node02",
  ip: "192.168.1.12",
  pos: { x: WORKERS_X, y: worker1.size.height + WORKER_GAP },
  apps: [
    { ns: "frontend", w: WEB, svc: SERVICES.web, port: 8080, pods: [PODS.webC] },
    {
      ns: "backend",
      w: REDIS,
      svc: SERVICES.redis,
      port: 6379,
      pods: [PODS.redis],
      extra: SERVICES.externalDb,
    },
  ],
  toApi: {
    kubelet: { at: API_IN.w2Kubelet, laneX: LANE_INNER },
    proxy: { at: API_IN.w2Proxy, laneX: LANE_OUTER },
  },
});

const WORKERS_H = worker1.size.height + WORKER_GAP + worker2.size.height;
const WORKERS_RIGHT = WORKERS_X + WORKER_W;

// Control plane: components on top, its own pods (CoreDNS in kube-system) below. Centred on the workers.
const CP_APP: App = {
  ns: "kube-system",
  w: COREDNS,
  svc: SERVICES.dns,
  port: 53,
  pods: [PODS.dnsA, PODS.dnsB],
};
const CP_H = CP_PODS_Y + AREA_TOP + namespaceLayout(CP_APP).size.height + PAD + 12;
const CP_POS: XY = { x: 0, y: Math.max(0, (WORKERS_H - CP_H) / 2) };
const API_ABS = add(add(CP_POS, COMP_AREA), API_REL);

const cpPods = podsArea(
  "cp-pods",
  "cp",
  { x: 10, y: CP_PODS_Y },
  add(CP_POS, { x: 10, y: CP_PODS_Y }),
  [CP_APP],
  CP_PODS_AREA,
);

const controlPlane: FlowNode[] = [
  zone("cp", CP_POS, { width: CP_W, height: CP_H }, CONTROL_PLANE_ZONE),
  zone(
    "cp-components",
    { x: COMP_AREA.x, y: COMP_AREA.y },
    { width: PODS_AREA_W, height: COMP_AREA.height },
    CP_COMPONENTS_AREA,
    "cp",
  ),
  component("scheduler", { x: COL1, y: 95 }, SCHEDULER, "cp-components"),
  component("controller", { x: COL1, y: 315 }, CONTROLLER_MANAGER, "cp-components"),
  component("etcd", { x: COL2, y: 45 }, ETCD, "cp-components"),
  component("apiserver", API_REL, API_SERVER, "cp-components"),
  component("ccm", { x: COL2, y: 375 }, CLOUD_CONTROLLER, "cp-components"),
  component("namespaces", { x: COL1, y: 430 }, NAMESPACE_LIST, "cp-components"),
  ...cpPods.nodes,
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
      "The API server reads and writes cluster state in etcd — every namespace, Deployment, ReplicaSet, Service and pod you see on the nodes is a record here. It is the ONLY part that talks to etcd, always over TLS.",
  }),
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
  ...cpPods.edges,
];

/* ======================= Across nodes ======================= */

// web pod on node01 → redis pod on node02. Its lane sits between the Deployment boxes and the
// Services (same x on both nodes); it enters low on each pod, below the Service lines.
const NET_LANE_X = WORKERS_X + PODS_AREA_X + PAD + PAD + DEP_W + 80;
const podNetwork = connect(
  PODS.webA.id,
  PODS.redis.id,
  [
    { side: "right", at: 90 },
    { side: "right", at: 90 },
  ],
  {
    kind: "network",
    label: "pod-to-pod · CNI",
    description:
      "web (10.244.1.2, node01) talks to redis (10.244.2.3, node02). It looks up redis.backend in CoreDNS, gets the Service IP, and kube-proxy's rules send it to this pod. Every pod can reach every pod by IP, even on another node, with no NAT — the CNI plugin (Flannel, Calico…) builds this network.",
    lane: { x: NET_LANE_X },
  },
  { twoWay: true },
);

/* ======================= Outside the cluster ======================= */

const webSvc1 = worker1.boxes[0];
const webSvc2 = worker2.boxes[0];
const lbSvc = worker1.boxes[1];
const backend = worker2.boxes[1];
const centreY = (b: { y: number; h: number }) => b.y + b.h / 2;
const CARD_H = 62; // plain card (title + subtitle)
const RIGHT_COL_X = WORKERS_RIGHT + 180;
const USER_LANE_X = WORKERS_RIGHT + 70; // user → web-svc lines turn here

// Each outside box sits level with the Service it talks to, so those lines run straight.
const LB_H = 92; // load balancer card: title, wrapped subtitle, address badge
const LB_POS = { x: RIGHT_COL_X, y: centreY(lbSvc.svcAbs) - LB_H / 2 };
const EXT_DB_POS = { x: RIGHT_COL_X, y: centreY(backend.extraAbs) - CARD_H / 2 };
// User: between the two web Services, but at least 90px below the load balancer.
const USER_POS = {
  x: RIGHT_COL_X,
  y: Math.max((centreY(webSvc1.svcAbs) + centreY(webSvc2.svcAbs)) / 2 - CARD_H / 2, LB_POS.y + LB_H + 90),
};

const outside: FlowNode[] = [
  component("kubectl", { x: -260, y: API_ABS.y + 6 }, KUBECTL),
  component("cloud-lb", LB_POS, CLOUD_LB),
  component("browser", USER_POS, BROWSER),
  component("external-db", EXT_DB_POS, EXTERNAL_DB),
];

const outsideEdges: ConnectionEdgeType[] = [
  // NodePort is open on EVERY node: the user can use either node's IP.
  ...[
    { box: webSvc1, at: 30, nodeIp: "192.168.1.11" },
    { box: webSvc2, at: 70, nodeIp: "192.168.1.12" },
  ].map(({ box, at, nodeIp }) =>
    connect("browser", box.ids.svc, [{ side: "left", at }, "right"], {
      kind: "request",
      label: `NodePort · ${nodeIp}:30080`,
      description: `The user opens http://${nodeIp}:30080. NodePort 30080 is open on EVERY node; kube-proxy's rules on that node send it to web-svc (port 80), which picks any web pod and forwards to targetPort 8080 — maybe on another node.`,
      lane: { x: USER_LANE_X },
    }),
  ),
  // LoadBalancer: user → cloud load balancer → a node's nodePort → nginx-lb → nginx pod.
  connect("browser", "cloud-lb", ["top", "bottom"], {
    kind: "request",
    label: "LoadBalancer · 203.0.113.10:80",
    description:
      "A different app: nginx-lb is a LoadBalancer Service, so the user opens http://203.0.113.10 — the cloud load balancer (EXTERNAL-IP of nginx-lb). No node IP or high port needed. (web-svc is a NodePort, so for web the user goes to a node directly.)",
  }),
  connect("cloud-lb", lbSvc.ids.svc, ["left", "right"], {
    kind: "request",
    label: "nodeIP :31000",
    description:
      "The cloud load balancer sends the request to nodePort 31000 on a node. A LoadBalancer Service is a NodePort Service with a cloud load balancer in front, made by cloud-controller-manager.",
  }),
  // ExternalName: just a DNS alias.
  connect(backend.ids.extra, "external-db", ["right", "left"], {
    kind: "dns",
    label: "CNAME",
    description:
      "ExternalName: a pod asks DNS for payments-db.backend and CoreDNS answers with a CNAME to db.example.com. No proxying, no ports, no pods — just a name.",
  }),
];

/* ======================= Export ======================= */

export const clusterEdges: ConnectionEdgeType[] = [
  ...controlPlaneEdges,
  ...worker1.edges,
  ...worker2.edges,
  podNetwork,
  ...outsideEdges,
];

// Zones come before their children (React Flow rule). withHandles gives each card exactly
// the connection points its lines use.
export const clusterNodes: FlowNode[] = withHandles(
  [...outside, ...controlPlane, ...worker1.nodes, ...worker2.nodes],
  clusterEdges,
);

/** What the Filter dropdown can switch off ("Parts of the cluster"). */
export const clusterSections: SectionFilter[] = [
  { id: "control-plane", label: "Control plane + kubectl", rootIds: ["cp", "kubectl"] },
  { id: "workers", label: "Worker nodes", rootIds: ["w1", "w2"] },
  {
    id: "outside",
    label: "Outside: user, load balancer, external DB",
    rootIds: ["browser", "cloud-lb", "external-db"],
  },
];
