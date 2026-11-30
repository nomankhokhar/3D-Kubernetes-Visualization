import { component, connect, withHandles, zone } from "@/lib/flow-helpers";
import type {
  ComponentData,
  ConnectionData,
  ConnectionEdgeType,
  FlowNode,
  SectionFilter,
  Side,
} from "@/lib/types";
import { deployment, replicaSet, type WorkloadInput } from "../core-concepts/workload-parts";
import { CARD_HEIGHTS } from "./card-heights";
import {
  EX,
  EXAMPLE_BOXES,
  FRESH_LOGS,
  LOKI_EX,
  type Area,
  type ExampleBox,
  type Item,
  type NsSpec,
} from "./examples";
import {
  API_SERVER,
  APISERVICE,
  COMP_AREA,
  CONTROLLER_MANAGER,
  CP_ZONE,
  ETCD,
  FLUENT_BIT_DS,
  JOURNAL,
  KUBECTL,
  LOKI,
  MANIFESTS,
  PODS_AREA,
  PROMETHEUS,
  containerd,
  fluentBitPod,
  kubelet,
  logFiles,
  logPod,
  metricsServerPod,
  nodeArea,
  nsZone,
  workerZone,
} from "./parts";

/*
 * Logging & Monitoring, as ONE diagram, LEFT → RIGHT:
 *
 *            ┌ Control Plane ───────────────────────┐      ┌ node01 ─────────────────────────────┐
 *            │ controller-manager   etcd            │      │ kubelet    [logging] [kube-system]  │
 * kubectl ─▶ │ (HPA)                kube-apiserver ─┼─logs─▶ containerd  fluent-bit metrics-server─┼─▶ Loki
 *            │ manifests            APIService ─────┼──────────────────────────────▶ ▲            │
 *            │ ┌ Node ─────────────────────────────┐│      │ /var/log/pods  [default] webapp-1    │
 *            │ │ kubelet ─────────▶ /var/log/pods  ││      │ journald                legacy-app  │
 *            │ │ containerd         journald       ││      └──────────────────────────────────────┘
 *            │ └───────────────────────────────────┘│      ┌ node02 ─ same, + webapp-2, api ──────┐
 *            └──────────────────────────────────────┘      └──────────────────────────────────────┘
 *
 * Metrics: kubelet (cAdvisor) ◀── metrics-server ◀── APIService ◀── API server ◀── kubectl top
 * Logs:    container stdout → containerd → /var/log/pods ◀── kubelet ◀── API server ◀── kubectl logs
 *          Fluent Bit (one per worker) reads the same files and ships them to Loki.
 */

const WIDE = 230;
const NARROW = 190;
const PAD = 15;
const ZONE_HEAD = 52;
const AREA_TOP = 45;
const BOX_TOP = 40;
const GAP = 20;
const CARD_GAP = 50; // between stacked node cards (room for the line between them)

/** Card height: measured in the browser (card-heights.ts), or a guess for a new card. */
function cardH(id: string, d: ComponentData) {
  if (CARD_HEIGHTS[id]) return CARD_HEIGHTS[id];
  const c = d.containers?.length ?? 0;
  const f = d.facts?.length ?? 0;
  const l = d.labels?.length ?? 0;
  return 62 + 49 * c + (f ? 13 + 17 * f : 0) + (l ? 24 : 0);
}
const cardW = (d: ComponentData) => (d.containers || d.facts ? WIDE : NARROW);

type XY = { x: number; y: number };
type Box = XY & { w: number; h: number };
const add = (a: XY, b: XY): XY => ({ x: a.x + b.x, y: a.y + b.y });

/** Absolute position + size of every card (to draw lines with exact turning points). */
const ABS = new Map<string, Box>();
function place(id: string, abs: XY, d: ComponentData) {
  ABS.set(id, { ...abs, w: cardW(d), h: cardH(id, d) });
}
const abs = (id: string) => {
  const a = ABS.get(id);
  if (!a) throw new Error(`no position for ${id}`);
  return a;
};
/** The point where a line leaves / enters a card: a side + % along it. */
function pt(id: string, side: Side, at = 50): XY {
  const b = abs(id);
  if (side === "left") return { x: b.x, y: b.y + (b.h * at) / 100 };
  if (side === "right") return { x: b.x + b.w, y: b.y + (b.h * at) / 100 };
  if (side === "top") return { x: b.x + (b.w * at) / 100, y: b.y };
  return { x: b.x + (b.w * at) / 100, y: b.y + b.h };
}

/* ======================= Namespace boxes ======================= */

/** A namespace box: its items stacked in one column (or two, side by side). */
function namespaceBox(ns: NsSpec, parentId: string, pos: XY, at: XY) {
  const nodes: FlowNode[] = [];
  const cols = ns.cols ?? 1;
  const colW = PAD + WIDE + PAD + PAD + PAD; // fits a Deployment box (pod + 2 frames)
  const colY = Array.from({ length: cols }, () => BOX_TOP);
  const widths: number[] = Array.from({ length: cols }, () => 0);

  ns.items.forEach((item: Item, i) => {
    const c = i % cols;
    const x = PAD + c * (colW + GAP);
    const y = colY[c];
    if (item.type === "pod") {
      const h = cardH(item.id, item.data);
      nodes.push(component(item.id, { x, y }, item.data, ns.id));
      place(item.id, add(at, { x, y }), item.data);
      colY[c] += h + GAP;
      widths[c] = Math.max(widths[c], WIDE);
    } else if (item.type === "ds") {
      const h = cardH(item.pod.id, item.pod.data);
      const w = PAD + WIDE + PAD;
      nodes.push(
        zone(item.id, { x, y }, { width: w, height: BOX_TOP + h + PAD }, item.data, ns.id),
        component(item.pod.id, { x: PAD, y: BOX_TOP }, item.pod.data, item.id),
      );
      place(item.pod.id, add(at, { x: x + PAD, y: y + BOX_TOP }), item.pod.data);
      colY[c] += BOX_TOP + h + PAD + GAP;
      widths[c] = Math.max(widths[c], w);
    } else {
      const h = cardH(item.pod.id, item.pod.data);
      const rsH = BOX_TOP + h + PAD;
      const depH = BOX_TOP + rsH + PAD;
      const rsW = PAD + WIDE + PAD;
      const depW = PAD + rsW + PAD;
      nodes.push(
        zone(item.id, { x, y }, { width: depW, height: depH }, deployment(item.w), ns.id),
        zone(
          `${item.id}-rs`,
          { x: PAD, y: BOX_TOP },
          { width: rsW, height: rsH },
          replicaSet(item.w, 1),
          item.id,
        ),
        component(item.pod.id, { x: PAD, y: BOX_TOP }, item.pod.data, `${item.id}-rs`),
      );
      place(item.pod.id, add(at, { x: x + PAD * 2, y: y + BOX_TOP * 2 }), item.pod.data);
      colY[c] += depH + GAP;
      widths[c] = Math.max(widths[c], depW);
    }
  });
  const width = PAD + widths.reduce((a, w) => a + w, 0) + GAP * (cols - 1) + PAD;
  const size = { width, height: Math.max(...colY) - GAP + PAD };
  return { nodes: [zone(ns.id, pos, size, ns.data, parentId), ...nodes], size };
}

/** A Pods area's namespace boxes, side by side. Returns where each box went. */
function layoutBoxes(list: NsSpec[], areaId: string, areaAbs: XY) {
  const nodes: FlowNode[] = [];
  let x = PAD;
  let bottom = 0;
  for (const ns of list) {
    const pos = { x, y: AREA_TOP };
    const box = namespaceBox(ns, areaId, pos, add(areaAbs, pos));
    nodes.push(...box.nodes);
    x += box.size.width + PAD;
    bottom = Math.max(bottom, AREA_TOP + box.size.height);
  }
  return { nodes, size: { width: x, height: bottom + PAD } };
}

/* ======================= The diagram's own pods ======================= */

const MS_W: WorkloadInput = {
  name: "metrics-server",
  replicas: 1,
  selector: "k8s-app=metrics-server",
  image: "registry.k8s.io/metrics-server/metrics-server:v0.7",
  hash: "6d94bc8694",
};

const LOGGING_NS = nsZone("logging", "The log shipper: a Fluent Bit DaemonSet, one pod per worker.");
const KUBE_SYSTEM_NS = nsZone("kube-system", "metrics-server lives here (one per cluster).");
const DEFAULT_NS = nsZone("default", "The apps whose logs we read.");

const MS_POD = {
  id: "pod-metrics-server",
  data: metricsServerPod("metrics-server-6d94bc8694-k2m8x", "10.244.1.3"),
};
const FB = {
  w1: { id: "pod-w1-fluent-bit", data: fluentBitPod("fluent-bit-x7k2p", "10.244.1.2", "node01") },
  w2: { id: "pod-w2-fluent-bit", data: fluentBitPod("fluent-bit-m3q8r", "10.244.2.2", "node02") },
};

const WEBAPP1 = logPod({
  name: "webapp-1",
  ip: "10.244.1.4",
  node: "node01",
  containers: [{ name: "simple-webapp", image: "event-simulator" }],
  facts: [{ key: "prints", value: "USER5 Failed to Login" }],
  summary:
    "A web app that prints every login to stdout. Course lab: a user can't log in — kubectl logs webapp-1 shows why.",
  points: ["Its lines end up in /var/log/pods/default_webapp-1_<uid>/simple-webapp/0.log on node01."],
  commands: ["kubectl logs webapp-1 | grep -i fail", "kubectl logs -f webapp-1"],
});

const LEGACY = logPod({
  name: "legacy-app",
  ip: "10.244.1.5",
  node: "node01",
  containers: [
    { name: "app", image: "legacy/app" },
    { name: "log-tailer", image: "busybox" },
  ],
  facts: [
    { key: "app writes", value: "/var/log/app.log" },
    { key: "shared", value: "emptyDir · logs" },
    { key: "log-tailer", value: "tail -F app.log" },
  ],
  summary:
    "An old app that writes its log to a FILE, not stdout — so kubectl logs shows nothing for it. A sidecar container shares the folder (emptyDir) and prints the file to ITS stdout.",
  points: [
    "kubectl logs legacy-app -c app → empty. kubectl logs legacy-app -c log-tailer → the log.",
    "Kubernetes 1.29+: a native sidecar is an initContainer with restartPolicy: Always.",
  ],
  commands: ["kubectl logs legacy-app -c log-tailer"],
});

const WEBAPP2 = logPod({
  name: "webapp-2",
  ip: "10.244.2.3",
  node: "node02",
  containers: [
    { name: "simple-webapp", image: "event-simulator" },
    { name: "db", image: "mysql:8" },
  ],
  facts: [{ key: "kubectl logs", value: "needs -c <container>" }],
  summary:
    "Two containers, so two log files. Without -c, kubectl picks the FIRST container and says 'Defaulted container \"simple-webapp\"'.",
  points: ["--all-containers --prefix shows both, each line tagged with its container."],
  commands: ["kubectl logs webapp-2 -c db", "kubectl logs webapp-2 --all-containers --prefix"],
  examTrap:
    "Multi-container pod: always add -c. Find names: kubectl get pod webapp-2 -o jsonpath='{.spec.containers[*].name}'",
});

const API = logPod({
  name: "api",
  ip: "10.244.2.4",
  node: "node02",
  status: "CrashLoopBackOff",
  containers: [{ name: "api", image: "shop/api:2.1" }],
  facts: [
    { key: "restarts", value: "5" },
    { key: "last exit", value: "Error · code 1" },
  ],
  summary:
    "Crashes a few seconds after it starts, so the kubelet restarts it again and again, waiting longer each time (CrashLoopBackOff). The error is in the PREVIOUS container's log.",
  points: [
    "kubectl logs api → the new container (just started, often empty).",
    "kubectl logs api --previous → the one that crashed: the real error.",
    "Back-off: 10s, 20s, 40s … up to 5 minutes between restarts.",
  ],
  commands: ["kubectl logs api --previous", "kubectl describe pod api | grep -A4 'Last State'"],
  examTrap: "CrashLoopBackOff → --previous. The current container's log is usually empty.",
});

const IDLE: Record<"w1" | "w2", NsSpec[]> = {
  w1: [
    {
      id: "w1-ns-logging",
      data: LOGGING_NS,
      items: [{ type: "ds", id: "w1-ds-fluent-bit", data: FLUENT_BIT_DS, pod: FB.w1 }],
    },
    {
      id: "w1-ns-kube-system",
      data: KUBE_SYSTEM_NS,
      items: [{ type: "deploy", id: "w1-deploy-metrics-server", w: MS_W, pod: MS_POD }],
    },
    {
      id: "w1-ns-default",
      data: DEFAULT_NS,
      items: [
        { type: "pod", id: "pod-webapp-1", data: WEBAPP1 },
        { type: "pod", id: "pod-legacy-app", data: LEGACY },
      ],
    },
  ],
  w2: [
    {
      id: "w2-ns-logging",
      data: LOGGING_NS,
      items: [{ type: "ds", id: "w2-ds-fluent-bit", data: FLUENT_BIT_DS, pod: FB.w2 }],
    },
    {
      id: "w2-ns-default",
      data: DEFAULT_NS,
      items: [
        { type: "pod", id: "pod-webapp-2", data: WEBAPP2 },
        { type: "pod", id: "pod-api", data: API },
      ],
    },
  ],
};

const LOG_FACTS = {
  cp: [
    { key: "kube-apiserver-…", value: "kube-apiserver/0.log" },
    { key: "etcd-…", value: "etcd/0.log" },
    { key: "kube-scheduler-…", value: "kube-scheduler/0.log" },
    { key: "kube-controller-…", value: "kube-controller-…/0.log" },
  ],
  w1: [
    { key: "fluent-bit-x7k2p", value: "fluent-bit/0.log" },
    { key: "metrics-server-…", value: "metrics-server/0.log" },
    { key: "webapp-1", value: "simple-webapp/0.log" },
    { key: "legacy-app", value: "app/0.log (empty!)" },
    { key: "", value: "log-tailer/0.log" },
  ],
  w2: [
    { key: "fluent-bit-m3q8r", value: "fluent-bit/0.log" },
    { key: "webapp-2", value: "simple-webapp/0.log" },
    { key: "", value: "db/0.log" },
    { key: "api", value: "api/5.log (now)" },
    { key: "", value: "api/4.log (--previous)" },
  ],
};

/* ======================= Control plane ======================= */

const COL_A = 30;
const COL_B = 330;
const API_Y = 200;
const CM_Y = 45;
const MAN_Y = 330;
const APISVC_Y = API_Y + cardH("apiserver", API_SERVER) + 60;
const COMP_W = COL_B + WIDE + 30;
const COMP_H =
  Math.max(MAN_Y + cardH("cp-manifests", MANIFESTS), APISVC_Y + cardH("apiservice", APISERVICE)) + 30;
const ROW_GAP = 40; // between the components area and the cp's Node area: two lines run here

const CP_KL = kubelet("controlplane");
const CP_RT = containerd("controlplane");
const CP_LOGS = logFiles("controlplane", LOG_FACTS.cp);
const cpRowTop = AREA_TOP;
const cpLower = cpRowTop + Math.max(cardH("cp-kubelet", CP_KL), cardH("cp-logs", CP_LOGS)) + CARD_GAP;
const CP_NODE_H =
  Math.max(
    cpRowTop + cardH("cp-kubelet", CP_KL) + CARD_GAP + cardH("cp-runtime", CP_RT),
    cpLower + cardH("cp-journal", JOURNAL),
  ) + 30;
const CP_NODE_Y = ZONE_HEAD + COMP_H + ROW_GAP;
const CP_W = 10 + COMP_W + 10;
const CP_H = CP_NODE_Y + CP_NODE_H + 12;

/* ======================= Workers ======================= */

const NODE_W = 290;
const CARD_X = 40; // node cards start here: two lanes on their left (kubelet → logs, kubelet → journald)
const PODS_X = 10 + NODE_W + 80; // room for two lanes between the Node and Pods areas
const GAP_W = 320; // between the control plane and the workers: lanes for the cross lines
const WX = CP_W + GAP_W;
const WORKER_GAP = 150; // between node01 and node02: lines from metrics-server run here

type WorkerSpec = { id: "w1" | "w2"; name: string; ip: string };
const WORKERS: WorkerSpec[] = [
  { id: "w1", name: "node01", ip: "192.168.1.11" },
  { id: "w2", name: "node02", ip: "192.168.1.12" },
];

/** The animations' example boxes for an area: every animation's boxes, each set from the left. */
function exampleBoxes(area: Area, areaId: string, areaAbs: XY) {
  const nodes: FlowNode[] = [];
  let h = 0;
  for (const boxes of Object.values(EXAMPLE_BOXES) as ExampleBox[][]) {
    const mine = boxes.filter((b) => b.area === area);
    // Boxes marked `same` reuse the previous box's spot (e.g. a pod recreated with a sidecar).
    let x = PAD;
    let last = PAD;
    for (const b of mine) {
      const at = b.same ? last : x;
      const pos = { x: at, y: AREA_TOP };
      const box = namespaceBox(b.ns, areaId, pos, add(areaAbs, pos));
      nodes.push(...box.nodes);
      last = at;
      if (!b.same) x += box.size.width + PAD;
      h = Math.max(h, AREA_TOP + box.size.height + PAD);
    }
  }
  return { nodes, height: h };
}

function workerNode(spec: WorkerSpec, pos: XY, minHeight = 0) {
  const { id } = spec;
  const KL = kubelet(spec.name);
  const RT = containerd(spec.name);
  const LOGS = logFiles(spec.name, LOG_FACTS[id]);
  const areaAbs = add(pos, { x: PODS_X, y: ZONE_HEAD });
  const pods = layoutBoxes(IDLE[id], `${id}-pods`, areaAbs);
  const ex = exampleBoxes(id, `${id}-pods`, areaAbs);

  // Node cards, top → bottom: kubelet, containerd, log files, journald.
  const nodeAbs = add(pos, { x: 10, y: ZONE_HEAD });
  let y = AREA_TOP;
  const at = (cid: string, d: ComponentData) => {
    const p = { x: CARD_X, y };
    place(cid, add(nodeAbs, p), d);
    y += cardH(cid, d) + CARD_GAP;
    return p;
  };
  const klPos = at(`${id}-kubelet`, KL);
  const rtPos = at(`${id}-runtime`, RT);
  const logsPos = at(`${id}-logs`, LOGS);
  place(`ex-${id}-logs`, add(nodeAbs, logsPos), FRESH_LOGS[id]);
  const jrPos = at(`${id}-journal`, JOURNAL);
  const nodeH = y - CARD_GAP + 30;

  const areaH = Math.max(nodeH, pods.size.height, ex.height, minHeight);
  const podsW = Math.max(pods.size.width, 900);
  const size = { width: PODS_X + podsW + 10, height: ZONE_HEAD + areaH + 12 };
  const nodes: FlowNode[] = [
    zone(id, pos, size, workerZone(spec.name, spec.ip)),
    zone(`${id}-node`, { x: 10, y: ZONE_HEAD }, { width: NODE_W, height: areaH }, nodeArea(spec.name), id),
    component(`${id}-kubelet`, klPos, KL, `${id}-node`),
    component(`${id}-runtime`, rtPos, RT, `${id}-node`),
    component(`${id}-logs`, logsPos, LOGS, `${id}-node`),
    component(`ex-${id}-logs`, logsPos, FRESH_LOGS[id], `${id}-node`), // animations only
    component(`${id}-journal`, jrPos, JOURNAL, `${id}-node`),
    zone(`${id}-pods`, { x: PODS_X, y: ZONE_HEAD }, { width: podsW, height: areaH }, PODS_AREA, id),
    ...pods.nodes,
    ...ex.nodes,
  ];
  return { nodes, size, nodeH: areaH };
}

/* ---------- positions ---------- */

// Lay out once to learn the heights, then again with both workers as tall as needed.
const probe = WORKERS.map((w) => workerNode(w, { x: WX, y: 0 }));
const workerY = [0, probe[0].size.height + WORKER_GAP];
const WORKERS_H = workerY[1] + probe[1].size.height;
const CP_POS: XY = { x: 0, y: Math.max(0, (WORKERS_H - CP_H) / 2) };
ABS.clear();
const workers = WORKERS.map((w, i) => workerNode(w, { x: WX, y: workerY[i] }));
const W_RIGHT = WX + Math.max(...workers.map((w) => w.size.width));

const COMP_ABS = add(CP_POS, { x: 10, y: ZONE_HEAD });
const CPN_ABS = add(CP_POS, { x: 10, y: CP_NODE_Y });
const cpCard = (id: string, p: XY, d: ComponentData, parent: "cp-components" | "cp-node") => {
  place(id, add(parent === "cp-components" ? COMP_ABS : CPN_ABS, p), d);
  return component(id, p, d, parent);
};

const controlPlane: FlowNode[] = [
  zone("cp", CP_POS, { width: CP_W, height: CP_H }, CP_ZONE),
  zone("cp-components", { x: 10, y: ZONE_HEAD }, { width: COMP_W, height: COMP_H }, COMP_AREA, "cp"),
  cpCard("controller", { x: COL_A, y: CM_Y }, CONTROLLER_MANAGER, "cp-components"),
  cpCard("cp-manifests", { x: COL_A, y: MAN_Y }, MANIFESTS, "cp-components"),
  cpCard("etcd", { x: COL_B, y: 45 }, ETCD, "cp-components"),
  cpCard("apiserver", { x: COL_B, y: API_Y }, API_SERVER, "cp-components"),
  cpCard("apiservice", { x: COL_B, y: APISVC_Y }, APISERVICE, "cp-components"),
  zone(
    "cp-node",
    { x: 10, y: CP_NODE_Y },
    { width: COMP_W, height: CP_NODE_H },
    nodeArea("controlplane"),
    "cp",
  ),
  cpCard("cp-kubelet", { x: COL_A, y: cpRowTop }, CP_KL, "cp-node"),
  cpCard("cp-logs", { x: COL_B, y: cpRowTop }, CP_LOGS, "cp-node"),
  cpCard("cp-runtime", { x: COL_A, y: cpRowTop + cardH("cp-kubelet", CP_KL) + CARD_GAP }, CP_RT, "cp-node"),
  cpCard("cp-journal", { x: COL_B, y: cpLower }, JOURNAL, "cp-node"),
];

// Outside the cluster, right of the workers: Loki level with the gap between the workers.
const OUT_X = W_RIGHT + 220;
const CORRIDOR = { top: workerY[0] + probe[0].size.height, bottom: workerY[1] };
const lokiY = (CORRIDOR.top + CORRIDOR.bottom) / 2 - cardH("loki", LOKI) / 2;
place("loki", { x: OUT_X, y: lokiY }, LOKI);
place(LOKI_EX.id, { x: OUT_X, y: lokiY }, LOKI_EX.data);
const outside: FlowNode[] = [
  component("loki", { x: OUT_X, y: lokiY }, LOKI),
  component(LOKI_EX.id, { x: OUT_X, y: lokiY }, LOKI_EX.data), // animations only
  component("prometheus", { x: OUT_X, y: lokiY + cardH("loki", LOKI) + 160 }, PROMETHEUS),
];
const kubectl = component("kubectl", { x: -280, y: abs("apiserver").y + 4 }, KUBECTL);
place("kubectl", { x: -280, y: abs("apiserver").y + 4 }, KUBECTL);

/* ======================= Lines ======================= */

const C = (i: number) => CORRIDOR.top + 22 * i; // corridor lanes between node01 and node02
const GAP_X = (n: number) => CP_POS.x + CP_W + n; // lanes between the control plane and the workers

const line = (
  kind: ConnectionData["kind"],
  label: string,
  description: string,
  more: Partial<ConnectionData> = {},
) => ({
  kind,
  label,
  description,
  ...more,
});

/** Lines inside one machine's Node area. */
function nodeLines(w: string, logs: string): ConnectionEdgeType[] {
  const k = abs(`${w}-kubelet`);
  const inner = k.x - 14;
  const lf = abs(logs);
  return [
    connect(
      `${w}-runtime`,
      logs,
      ["bottom", "top"],
      line(
        "logs",
        "writes stdout",
        "containerd saves everything each container prints (stdout / stderr) into its log file here.",
      ),
    ),
    connect(
      `${w}-kubelet`,
      logs,
      [
        { side: "left", at: 85 },
        { side: "left", at: 50 },
      ],
      line(
        "logs",
        "reads",
        "For kubectl logs, the kubelet reads the container's log file and streams it to the API server.",
        {
          via: [
            { x: inner, y: pt(`${w}-kubelet`, "left", 85).y },
            { x: inner, y: lf.y + lf.h / 2 },
          ],
        },
      ),
    ),
  ];
}

function journalLine(w: string): ConnectionEdgeType {
  const k = abs(`${w}-kubelet`);
  const j = abs(`${w}-journal`);
  return connect(
    `${w}-kubelet`,
    `${w}-journal`,
    [{ side: "left", at: 65 }, "left"],
    line(
      "logs",
      "own logs",
      "The kubelet is a systemd service: its own logs go to the journal (journalctl -u kubelet).",
      {
        via: [
          { x: k.x - 28, y: pt(`${w}-kubelet`, "left", 65).y },
          { x: k.x - 28, y: j.y + j.h / 2 },
        ],
      },
    ),
  );
}

/** apiserver → a worker's kubelet (kubectl logs), into the kubelet's left side. */
function logsCall(w: "w1" | "w2", laneX: number, at: number): ConnectionEdgeType {
  const from = pt("apiserver", "right", at);
  const to = pt(`${w}-kubelet`, "left", 30);
  return connect(
    "apiserver",
    `${w}-kubelet`,
    [
      { side: "right", at },
      { side: "left", at: 30 },
    ],
    line(
      "logs",
      `logs · ${w === "w1" ? "node01" : "node02"}:10250`,
      "kubectl logs: the API server calls the kubelet on the pod's node (port 10250) and streams the log back.",
      {
        via: [
          { x: laneX, y: from.y },
          { x: laneX, y: to.y },
        ],
      },
    ),
  );
}

/** metrics-server's 4 lines, all leaving its bottom into the corridor between node01 and node02. */
function metricsLines(ms: string): ConnectionEdgeType[] {
  const b = (at: number) => pt(ms, "bottom", at);
  const k1 = pt("w1-kubelet", "right", 30);
  const k2 = pt("w2-kubelet", "right", 30);
  const as = pt("apiservice", "right", 50);
  const cpk = pt("cp-kubelet", "top", 85);
  const laneW1 = abs("w1-kubelet").x + abs("w1-kubelet").w + 35;
  const laneW2 = abs("w2-kubelet").x + abs("w2-kubelet").w + 35;
  const band = CP_POS.y + CP_NODE_Y - ROW_GAP + 28;
  const scrape = (n: string) =>
    `metrics-server asks ${n}'s kubelet for CPU / memory every 15 seconds (GET :10250/metrics/resource). The kubelet's cAdvisor measured every container.`;
  return [
    connect(
      ms,
      "w1-kubelet",
      [
        { side: "bottom", at: 20 },
        { side: "right", at: 30 },
      ],
      line("metrics", "scrape :10250", scrape("node01"), {
        via: [
          { x: b(20).x, y: C(1) },
          { x: laneW1, y: C(1) },
          { x: laneW1, y: k1.y },
        ],
      }),
    ),
    connect(
      "apiservice",
      ms,
      ["right", { side: "bottom", at: 40 }],
      line(
        "metrics",
        "proxy → metrics-server",
        "kubectl top: the API server sends /apis/metrics.k8s.io requests to the metrics-server Service, as the APIService says.",
        {
          via: [
            { x: GAP_X(150), y: as.y },
            { x: GAP_X(150), y: C(2) },
            { x: b(40).x, y: C(2) },
          ],
          labelAt: "source",
        },
      ),
    ),
    connect(
      ms,
      "cp-kubelet",
      [
        { side: "bottom", at: 60 },
        { side: "top", at: 85 },
      ],
      line("metrics", "scrape controlplane", scrape("controlplane"), {
        via: [
          { x: b(60).x, y: C(3) },
          { x: GAP_X(200), y: C(3) },
          { x: GAP_X(200), y: band },
          { x: cpk.x, y: band },
        ],
      }),
    ),
    connect(
      ms,
      "w2-kubelet",
      [
        { side: "bottom", at: 80 },
        { side: "right", at: 30 },
      ],
      line("metrics", "scrape :10250", scrape("node02"), {
        via: [
          { x: b(80).x, y: C(4) },
          { x: laneW2, y: C(4) },
          { x: laneW2, y: k2.y },
        ],
      }),
    ),
  ];
}

/** A Fluent Bit pod: reads its node's log files (left), ships to Loki (up, then right). */
function fluentLines(w: "w1" | "w2", fb: string, logs: string, loki: string): ConnectionEdgeType[] {
  const l = pt(fb, "left", 50);
  const lf = pt(logs, "right", 50);
  const laneF = abs(`${w}-kubelet`).x + abs(`${w}-kubelet`).w + 65;
  const top = pt(fb, "top", 95);
  const up = w === "w1" ? workerY[0] - 40 : C(5);
  const into = pt(loki, "left", w === "w1" ? 30 : 70);
  const laneL = W_RIGHT + (w === "w1" ? 140 : 90);
  return [
    connect(
      fb,
      logs,
      ["left", "right"],
      line(
        "logs",
        "tail /var/log",
        "Fluent Bit mounts the node's /var/log (hostPath) and reads every new line of every container's log file.",
        {
          via: [
            { x: laneF, y: l.y },
            { x: laneF, y: lf.y },
          ],
        },
      ),
    ),
    connect(
      fb,
      loki,
      [
        { side: "top", at: 95 },
        { side: "left", at: w === "w1" ? 30 : 70 },
      ],
      line(
        "logs",
        "ship",
        "Fluent Bit sends each line, tagged with pod / namespace / labels, to Loki, where it stays after the pod is gone.",
        {
          via: [
            { x: top.x, y: up },
            { x: laneL, y: up },
            { x: laneL, y: into.y },
          ],
        },
      ),
    ),
  ];
}

const cpLines: ConnectionEdgeType[] = [
  connect(
    "kubectl",
    "apiserver",
    ["right", "left"],
    line("request", "HTTPS :6443", "kubectl top / kubectl logs: every command goes to the API server first."),
  ),
  connect(
    "apiserver",
    "etcd",
    ["top", "bottom"],
    line("storage", "objects only", "etcd stores objects. Metrics and logs are NOT saved here."),
  ),
  connect(
    "apiserver",
    "apiservice",
    ["bottom", "top"],
    line(
      "request",
      "/apis/metrics.k8s.io",
      "Requests for the metrics API are handed to the APIService, which points at metrics-server.",
    ),
  ),
  connect(
    "controller",
    "apiserver",
    ["right", { side: "left", at: 15 }],
    line(
      "watch",
      "HPA reads metrics",
      "The HPA controller reads pod CPU / memory from metrics.k8s.io every 15 s and scales Deployments.",
      {
        lane: { x: COMP_ABS.x + 295 },
      },
    ),
  ),
  connect(
    "cp-manifests",
    "cp-kubelet",
    ["bottom", "top"],
    line(
      "runtime",
      "static pods",
      "The controlplane's kubelet runs the API server, etcd, scheduler and controller-manager from these files.",
    ),
  ),
  connect(
    "apiserver",
    "cp-kubelet",
    [
      { side: "left", at: 85 },
      { side: "top", at: 65 },
    ],
    line(
      "logs",
      "logs :10250",
      "kubectl logs for a control-plane pod: the API server asks this machine's kubelet.",
      {
        via: [
          { x: COMP_ABS.x + 280, y: pt("apiserver", "left", 85).y },
          { x: COMP_ABS.x + 280, y: CP_POS.y + CP_NODE_Y - ROW_GAP + 14 },
          { x: pt("cp-kubelet", "top", 65).x, y: CP_POS.y + CP_NODE_Y - ROW_GAP + 14 },
        ],
      },
    ),
  ),
  connect(
    "cp-kubelet",
    "cp-runtime",
    ["bottom", "top"],
    line("runtime", "CRI", "The kubelet asks containerd to run the control-plane containers."),
  ),
  connect(
    "cp-kubelet",
    "cp-logs",
    [
      { side: "right", at: 40 },
      { side: "left", at: 40 },
    ],
    line(
      "logs",
      "reads",
      "kubectl logs -n kube-system kube-apiserver-controlplane: the kubelet reads this file.",
      {
        lane: { x: COMP_ABS.x + 285 },
      },
    ),
  ),
  connect(
    "cp-runtime",
    "cp-logs",
    ["right", { side: "left", at: 85 }],
    line(
      "logs",
      "writes stdout",
      "containerd writes each control-plane container's output here. crictl logs reads the same files.",
      {
        lane: { x: COMP_ABS.x + 300 },
      },
    ),
  ),
  connect(
    "cp-kubelet",
    "cp-journal",
    [{ side: "right", at: 85 }, "left"],
    line("logs", "own logs", "The kubelet's own logs: journalctl -u kubelet.", {
      lane: { x: COMP_ABS.x + 315 },
    }),
  ),
];

const workerLines: ConnectionEdgeType[] = WORKERS.flatMap((w) => [
  connect(
    `${w.id}-kubelet`,
    `${w.id}-runtime`,
    ["bottom", "top"],
    line("runtime", "CRI", "The kubelet asks containerd to start the pod's containers."),
  ),
  ...nodeLines(w.id, `${w.id}-logs`),
  ...nodeLines(w.id, `ex-${w.id}-logs`),
  journalLine(w.id),
]);

const crossLines: ConnectionEdgeType[] = [
  logsCall("w1", GAP_X(60), 25),
  logsCall("w2", GAP_X(100), 45),
  ...metricsLines(MS_POD.id),
  ...fluentLines("w1", FB.w1.id, "w1-logs", "loki"),
  ...fluentLines("w2", FB.w2.id, "w2-logs", "loki"),
];

/* ---------- the animations' own lines ---------- */

const exampleLines: ConnectionEdgeType[] = [
  ...metricsLines(EX.metricsServer.id),
  ...(["w1", "w2"] as const).flatMap((w) => fluentLines(w, EX.fluentBit[w].id, `ex-${w}-logs`, LOKI_EX.id)),
];

/* ======================= Export ======================= */

export const loggingEdges: ConnectionEdgeType[] = [
  ...cpLines,
  ...workerLines,
  ...crossLines,
  ...exampleLines,
];

export const loggingNodes: FlowNode[] = withHandles(
  [kubectl, ...controlPlane, ...workers.flatMap((w) => w.nodes), ...outside],
  loggingEdges,
);

export const loggingSections: SectionFilter[] = [
  { id: "control-plane", label: "Control plane + kubectl", rootIds: ["cp", "kubectl"] },
  { id: "node01", label: "node01", rootIds: ["w1"] },
  { id: "node02", label: "node02", rootIds: ["w2"] },
  { id: "outside", label: "Outside the cluster (Loki, Prometheus)", rootIds: ["loki", "prometheus"] },
];
