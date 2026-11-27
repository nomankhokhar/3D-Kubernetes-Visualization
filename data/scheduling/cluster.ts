import { component, connect, withHandles, zone, type Anchor } from "@/lib/flow-helpers";
import type {
  ComponentData,
  ConnectionData,
  ConnectionEdgeType,
  ContainerSpec,
  FlowNode,
  SectionFilter,
  ZoneData,
} from "@/lib/types";
import { deployment, replicaSet } from "../core-concepts/workload-parts";
import { CARD_HEIGHTS } from "./card-heights";
import {
  EMPTY_FOLDER,
  EXAMPLE_BOXES,
  FRESH_NODES,
  SECOND,
  STATIC_FOLDER,
  STATIC_WEB,
  WEBHOOK,
  fresh,
  type Area,
  type ExampleBox,
} from "./examples";
import {
  ADMISSION,
  API_SERVER,
  CONTAINERD,
  CONTROLLER_MANAGER,
  CP_NODE,
  ETCD,
  KUBECTL,
  KUBELET,
  MANIFESTS_CP,
  PRIORITY_CLASSES,
  SCHEDULER_ZONE,
  STAGE_BIND,
  STAGE_FILTER,
  STAGE_QUEUE,
  STAGE_SCORE,
  STATIC_PATH_W1,
  daemonSet,
  nodeInfo,
  nsZone,
  schedPod,
} from "./parts";

/*
 * Scheduling, as ONE diagram, LEFT → RIGHT (same shape as Core Concepts):
 *
 *            ┌ Control Plane ─────────────────────────────┐      ┌ node01 ┐ ssd, blue, no taint
 * kubectl ─▶ │ PriorityClasses      etcd                  │ ◀──▶ ├ node02 ┤ taint spray=mortein
 *            │ ┌ kube-scheduler ┐   kube-apiserver ◀─────┐│      ├ node03 ┤ small, nearly full
 *            │ │ 1 Queue        │   Admission (mutate →   ││      └────────┘
 *            │ │ 2 Filter       │              validate)  ││
 *            │ │ 3 Score        │   controlplane node     ││  Each worker: [Node object + kubelet +
 *            │ │ 4 Bind ────────┼─▶ manifests (static)    ││  containerd]  [Pods in namespace boxes,
 *            │ └────────────────┘                         ││  each pod shows the fields the
 *            │ controller-manager                         ││  scheduler reads]
 *            │ [Pods: kube-system: my-scheduler, kube-proxy]│
 *            └────────────────────────────────────────────┘
 *
 * Every pod on the nodes is there for a reason from the notes: affinity (blue), nodeSelector +
 * LimitRange + quota + priority (db), static pod, second scheduler, toleration (bee),
 * DaemonSets, OOMKilled (elephant), and the preemption victim (low-prio-pod).
 */

const WIDE = 230;
const PAD = 15;
const ZONE_HEAD = 52;
const AREA_TOP = 45;
const BOX_TOP = 40;
const GAP = 20;
const RS_W = PAD + WIDE + PAD; // 260
const DEP_W = PAD + RS_W + PAD; // 290
const SIDE_GAP = 110;
const SIDE_X = PAD + DEP_W + SIDE_GAP; // side cards (Service, LimitRange…) in a namespace box
const NS_W = SIDE_X + WIDE + PAD; // 660
const PODS_AREA_W = PAD + NS_W + PAD; // 690

/**
 * Card height. Real heights were measured in the browser (text that wraps makes cards taller);
 * the formula is the fallback for new cards: re-measure after adding one.
 */
function cardH(id: string, d: ComponentData) {
  if (CARD_HEIGHTS[id]) return CARD_HEIGHTS[id];
  const c = d.containers?.length ?? 0;
  const f = d.facts?.length ?? 0;
  const l = d.labels?.length ?? 0;
  return 62 + 49 * c + (f ? 13 + 17 * f : 0) + (l ? 24 : 0);
}

type XY = { x: number; y: number };
const add = (a: XY, b: XY): XY => ({ x: a.x + b.x, y: a.y + b.y });

/** Abs. positions of every card, filled while laying out (for lanes and via points). */
const ABS = new Map<string, XY & { w: number; h: number }>();
function place(id: string, abs: XY, d: ComponentData) {
  const w = d.containers || d.facts ? WIDE : 190;
  ABS.set(id, { ...abs, w, h: cardH(id, d) });
}

/* ======================= Pods ======================= */

export type PodSpec = { id: string; data: ComponentData };
const C = (name: string, image: string, port?: number): ContainerSpec[] => [{ name, image, port }];

function mk(id: string, data: Parameters<typeof schedPod>[0]): PodSpec {
  return { id, data: schedPod(data) };
}

const BLUE = { name: "blue", replicas: 2, selector: "app=blue", image: "nginx", hash: "6c9f7b" };

const blueNote = {
  summary:
    "From the practice question: Deployment blue must run on node01 only. Its pod template has node affinity color In [blue], and only node01 has the label color=blue.",
  points: [
    "Affinity lives in the POD TEMPLATE: spec.template.spec.affinity.",
    "requiredDuringScheduling… = a must (Filter). preferredDuringScheduling… = a wish with a weight (Score).",
    "…IgnoredDuringExecution = removing the label later does NOT move this pod.",
    "Operators: In, NotIn, Exists, DoesNotExist, Gt, Lt.",
  ],
  commands: [
    "kubectl label nodes node01 color=blue",
    "kubectl create deployment blue --image=nginx --replicas=2",
    "kubectl edit deployment blue   # add spec.template.spec.affinity",
  ],
  examTrap:
    "Affinity ATTRACTS but doesn't block others. Taints BLOCK but don't attract. To keep a node for one app, use both.",
};

const P = {
  // ---- node01: ssd, color=blue, no taint ----
  blueA: mk("pod-blue-a", {
    name: "blue-6c9f7b-k2m8x",
    ip: "10.244.1.2",
    node: "node01",
    containers: C("nginx", "nginx", 80),
    facts: [
      { key: "affinity", value: "color In [blue]" },
      { key: "requests", value: "cpu 1200m" },
    ],
    ...blueNote,
  }),
  blueB: mk("pod-blue-b", {
    name: "blue-6c9f7b-p9z4q",
    ip: "10.244.1.3",
    node: "node01",
    containers: C("nginx", "nginx", 80),
    facts: [
      { key: "affinity", value: "color In [blue]" },
      { key: "requests", value: "cpu 1200m" },
    ],
    ...blueNote,
  }),
  staticBusybox: mk("pod-static-busybox", {
    name: "static-busybox-node01",
    ip: "10.244.1.4",
    node: "node01",
    subtitle: "Static pod · mirror in kubectl",
    status: "Mirror",
    containers: C("busybox", "busybox · sleep 1000"),
    facts: [
      { key: "made by", value: "kubelet, from a file" },
      { key: "owner", value: "Node/node01" },
    ],
    summary:
      "A static pod: node01's kubelet runs it straight from /etc/kubernetes/manifests/static-busybox.yaml. No API server or scheduler was involved. What kubectl shows is a read-only MIRROR pod.",
    points: [
      "Name = pod name + '-' + node name. That's how you spot a static pod.",
      "kubectl delete pod → it comes back (the file is still there). Delete the FILE instead.",
      "Static pod vs DaemonSet pod: static = kubelet + file on ONE node, works with the control plane down; DaemonSet = controller + API, one per node, rolling updates.",
    ],
    commands: [
      "kubectl get pod static-busybox-node01 -o yaml | grep -A3 ownerReferences   # kind: Node",
      "ssh node01 && rm /etc/kubernetes/manifests/static-busybox.yaml",
    ],
    examTrap:
      "'Delete the static pod' = find its node (kubectl get pods -o wide), ssh there, find staticPodPath in /var/lib/kubelet/config.yaml, delete the file.",
  }),
  nginxCustom: mk("pod-nginx-custom", {
    name: "nginx-custom",
    ip: "10.244.1.5",
    node: "node01",
    containers: C("nginx", "nginx", 80),
    facts: [
      { key: "schedulerName", value: "my-scheduler" },
      { key: "placed by", value: "my-scheduler" },
    ],
    summary:
      "This pod asked for a different scheduler with spec.schedulerName: my-scheduler. The default scheduler ignored it; my-scheduler (a pod on the control plane) placed it.",
    points: [
      "The name must match the PROFILE in my-scheduler's config, not the scheduler pod's name.",
      "If my-scheduler is down, this pod stays Pending forever — no other scheduler will touch it.",
    ],
    commands: ["kubectl get events -o wide | grep nginx-custom   # SOURCE: my-scheduler"],
    examTrap:
      "Wrong schedulerName → Pending with no error at all. Check the name in the scheduler's ConfigMap.",
  }),
  db: mk("pod-db", {
    name: "db",
    ip: "10.244.1.6",
    node: "node01",
    containers: C("postgres", "postgres:16", 5432),
    labels: ["app=db"],
    facts: [
      { key: "nodeSelector", value: "disktype=ssd" },
      { key: "priorityClass", value: "high-priority" },
      { key: "requests ← LR", value: "cpu 100m · 32Mi" },
      { key: "limits ← LR", value: "cpu 250m · 64Mi" },
    ],
    summary:
      "The pod the 'Schedule a pod' walkthrough creates. nodeSelector disktype=ssd → only node01 fits. It set no resources, so the LimitRange in dev filled them in, and the ResourceQuota counted them.",
    points: [
      "nodeSelector is strict: no node with the label → Pending (FailedScheduling: didn't match node selector).",
      "In a Deployment it goes in spec.template.spec.nodeSelector (selector.matchLabels picks PODS, nodeSelector picks NODES).",
      "Labels (app=db) are for selecting; annotations hold extra info (build id, contact) and can't be selected on.",
      "requests = what the scheduler reserves. limits = the cap: over the CPU limit → slowed down; over the memory limit → killed (OOMKilled).",
    ],
    commands: [
      "kubectl get pods --selector app=db",
      "kubectl get pod db -o jsonpath='{.spec.containers[0].resources}'",
    ],
    examTrap:
      "You can't edit a running pod's nodeSelector or resources. Export with -o yaml, fix, kubectl replace --force -f.",
  }),
  w1Proxy: dsPod("w1", "kube-proxy", "x7k2p", "10.244.1.7", "everything (Exists)"),
  w1Log: dsPod("w1", "log-agent", "h4n6t", "10.244.1.8", "nothing"),

  // ---- node02: tainted spray=mortein:NoSchedule ----
  bee: mk("pod-bee", {
    name: "bee",
    ip: "10.244.2.2",
    node: "node02",
    containers: C("nginx", "nginx", 80),
    facts: [
      { key: "tolerates", value: "spray=mortein" },
      { key: "effect", value: "NoSchedule" },
    ],
    summary:
      "The only app pod on node02. node02 has a sign on the door: spray=mortein:NoSchedule. bee has the pass (a matching toleration), so it may enter.",
    points: [
      "A toleration ALLOWS a pod onto a tainted node; it doesn't FORCE it there. bee could also land on node01/03.",
      "To make bee run ONLY on node02: toleration + node affinity/nodeSelector together.",
      "operator: Equal needs key + value; operator: Exists needs only the key.",
    ],
    commands: [
      "kubectl taint nodes node02 spray=mortein:NoSchedule",
      "kubectl run bee --image=nginx --dry-run=client -o yaml > bee.yaml   # add tolerations",
    ],
    examTrap: "Toleration values go in quotes, and key, value AND effect must all match the taint.",
  }),
  w2Proxy: dsPod("w2", "kube-proxy", "m3q8r", "10.244.2.3", "everything (Exists)"),

  // ---- node03: small and nearly full ----
  webhook: mk("pod-webhook", {
    name: "image-policy-5d8f4c-x1w2e",
    ip: "10.244.3.2",
    node: "node03",
    containers: C("webhook", "myregistry/webhook", 8443),
    facts: [{ key: "answers", value: "AdmissionReview" }],
    summary:
      "Your own admission webhook: an HTTPS server. The API server sends it every matching request (e.g. CREATE pods) and it answers allowed: true or false (validating), or sends back changes (mutating).",
    points: [
      "Registered with a ValidatingWebhookConfiguration or MutatingWebhookConfiguration pointing at its Service.",
      "TLS is required: the cert is in a Secret, the CA in the webhook config's caBundle.",
    ],
    commands: [
      "kubectl create secret tls webhook-server-tls --cert=… --key=… -n webhook-system",
      "kubectl get validatingwebhookconfigurations",
    ],
    examTrap:
      "failurePolicy: Fail + webhook down = every matching request is REJECTED. Ignore = let them through.",
  }),
  lowPrio: mk("pod-low-prio", {
    name: "low-prio-pod",
    ip: "10.244.3.3",
    node: "node03",
    containers: C("nginx", "nginx", 80),
    facts: [
      { key: "priorityClass", value: "low-priority (1000)" },
      { key: "requests", value: "cpu 1500m" },
    ],
    summary:
      "A low-priority pod using most of node03. When a higher-priority pod can't fit anywhere, the scheduler can evict THIS one to make room (preemption).",
    points: [
      "Evicted pods get a graceful shutdown. If a Deployment owns it, a new copy goes back in the queue.",
    ],
    commands: ["kubectl get pods -o custom-columns=NAME:.metadata.name,PRIORITY:.spec.priority"],
  }),
  elephant: mk("pod-elephant", {
    name: "elephant",
    ip: "10.244.3.4",
    node: "node03",
    status: "OOMKilled",
    containers: C("stress", "polinux/stress"),
    facts: [
      { key: "limits", value: "memory 20Mi" },
      { key: "uses", value: "~150Mi → killed" },
    ],
    summary:
      "From the practice question: the stress app needs more memory than its 20Mi limit, so it is killed again and again (OOMKilled → CrashLoopBackOff).",
    points: [
      "Memory over the limit → KILLED. CPU over the limit → only SLOWED (throttled).",
      "Fix: raise limits.memory (e.g. 20Mi → 200Mi) and recreate the pod.",
      "Only a limit set? Then the request = the limit.",
    ],
    commands: [
      "kubectl describe pod elephant | grep -A3 'Last State'   # Reason: OOMKilled",
      "kubectl get pod elephant -o yaml > e.yaml   # edit limits",
      "kubectl replace --force -f e.yaml",
    ],
    examTrap: "1 CPU = 1000m. Mi (1024×1024) is not M (1000×1000).",
  }),
  mosquito: mk("pod-mosquito", {
    name: "mosquito",
    ip: "10.244.3.5",
    node: "node03",
    containers: C("nginx", "nginx", 80),
    facts: [{ key: "tolerates", value: "nothing" }],
    summary:
      "No toleration, so the spray=mortein taint keeps it OFF node02 (and the control-plane taint keeps it off the controlplane). It landed on node03.",
    points: [
      "If every node were tainted, mosquito would stay Pending: '…had untolerated taint {spray: mortein}'.",
    ],
    commands: ["kubectl describe pod mosquito | grep -A5 Events"],
  }),
  critical: mk("pod-critical", {
    name: "critical-app",
    ip: "10.244.3.6",
    node: "node03",
    containers: C("nginx", "nginx", 80),
    facts: [
      { key: "priorityClass", value: "high-priority" },
      { key: "requests", value: "cpu 1500m" },
    ],
    summary:
      "The practice question: critical-app was Pending (no room, priority 0). Recreated with high-priority, the scheduler evicted low-prio-pod and put it here.",
    points: ["nominatedNodeName shows where a preempting pod will go while the victim shuts down."],
    commands: ["kubectl get pod critical-app -o wide"],
  }),
  w3Proxy: dsPod("w3", "kube-proxy", "t5v9b", "10.244.3.7", "everything (Exists)"),
  w3Log: dsPod("w3", "log-agent", "c8j2d", "10.244.3.8", "nothing"),

  // ---- controlplane ----
  myScheduler: mk("pod-my-scheduler", {
    name: "my-scheduler",
    ip: "10.244.0.4",
    node: "controlplane",
    containers: C("kube-second-scheduler", "registry.k8s.io/kube-scheduler", 10259),
    facts: [
      { key: "config", value: "my-scheduler-config" },
      { key: "answers to", value: "my-scheduler" },
    ],
    summary:
      "A SECOND scheduler, running as a pod in kube-system. It uses the same kube-scheduler image with its own config file, and only handles pods with schedulerName: my-scheduler.",
    points: [
      "Its config (KubeSchedulerConfiguration) comes from the ConfigMap my-scheduler-config, mounted as a file.",
      "Needs its own ServiceAccount + RBAC to watch pods and create Bindings.",
      "Several copies? Turn on leaderElection so only one acts at a time.",
      "Custom schedulers are used for gang scheduling (AI jobs), bin packing (save cost), load-aware placement.",
    ],
    commands: [
      "kubectl create configmap my-scheduler-config -n kube-system --from-file=my-scheduler-config.yaml",
      "kubectl logs my-scheduler -n kube-system",
    ],
    examTrap:
      "Old notes use --address=127.0.0.1: that flag was removed and the pod crashes. Use --config only.",
  }),
  cpProxy: dsPod("cp", "kube-proxy", "z2w7k", "192.168.1.10", "everything (Exists)"),
};

function dsPod(node: string, name: string, suffix: string, ip: string, tolerates: string): PodSpec {
  const nodeName = node === "cp" ? "controlplane" : `node0${node.slice(1)}`;
  const isProxy = name === "kube-proxy";
  return mk(`pod-${node}-${name}`, {
    name: `${name}-${suffix}`,
    ip,
    node: nodeName,
    containers: isProxy
      ? C("kube-proxy", "registry.k8s.io/kube-proxy")
      : C("fluentd", "fluentd-elasticsearch"),
    facts: [{ key: "tolerates", value: tolerates }],
    summary: isProxy
      ? `kube-proxy's copy on ${nodeName}. Its DaemonSet tolerates EVERY taint (operator: Exists, no key), so it runs on all 4 nodes, even the controlplane and node02.`
      : `log-agent's copy on ${nodeName}. Its DaemonSet has no tolerations, so it runs only on untainted nodes: node01 and node03.`,
    points: [
      "Made by the DaemonSet controller, then placed by the scheduler (node affinity pins it to this one node).",
      ...(isProxy ? ["kube-proxy uses hostNetwork, so its 'IP' is the node's own IP."] : []),
    ],
    commands: [`kubectl get pods -n kube-system -o wide | grep ${name}`],
  });
}

/* ======================= Namespace boxes ======================= */

type Item =
  | { type: "pod"; pod: PodSpec }
  | { type: "deploy"; w: typeof BLUE; pods: PodSpec[] }
  | { type: "ds"; id: string; data: ZoneData; pod: PodSpec };

type SideCard = {
  id: string;
  data: ComponentData;
  to: string;
  from?: Anchor;
  into: Anchor;
  line: ConnectionData;
};

export type NsSpec = { id: string; data: ZoneData; items: Item[]; side?: SideCard[] };

/**
 * Namespace box. Without side cards, its pods / owner boxes go in two columns (each item into the
 * shorter column). With side cards (Service, LimitRange…), pods go in one column and the side
 * cards sit to the right, level with the pod they point at.
 */
function namespaceBox(ns: NsSpec, parentId: string, pos: XY, abs: XY) {
  const nodes: FlowNode[] = [];
  const edges: ConnectionEdgeType[] = [];
  const podY = new Map<string, number>(); // centre y of each pod inside the box
  const hasSide = Boolean(ns.side?.length);
  const cols = hasSide || ns.items.length === 1 ? 1 : 2;
  const colX = [PAD, PAD + DEP_W + GAP];
  const colY = [BOX_TOP, BOX_TOP];

  for (const item of ns.items) {
    const c = cols === 2 && colY[1] < colY[0] ? 1 : 0;
    const x = colX[c];
    const y = colY[c];
    if (item.type === "pod") {
      const h = cardH(item.pod.id, item.pod.data);
      nodes.push(component(item.pod.id, { x, y }, item.pod.data, ns.id));
      place(item.pod.id, add(abs, { x, y }), item.pod.data);
      podY.set(item.pod.id, y + h / 2);
      colY[c] += h + GAP;
    } else if (item.type === "ds") {
      const h = cardH(item.pod.id, item.pod.data);
      nodes.push(
        zone(item.id, { x, y }, { width: RS_W, height: BOX_TOP + h + PAD }, item.data, ns.id),
        component(item.pod.id, { x: PAD, y: BOX_TOP }, item.pod.data, item.id),
      );
      place(item.pod.id, add(abs, { x: x + PAD, y: y + BOX_TOP }), item.pod.data);
      podY.set(item.pod.id, y + BOX_TOP + h / 2);
      colY[c] += BOX_TOP + h + PAD + GAP;
    } else {
      const depId = `${ns.id}-deploy`;
      const rsId = `${ns.id}-rs`;
      const hs = item.pods.map((p) => cardH(p.id, p.data));
      const podsH = hs.reduce((a, h) => a + h, 0) + GAP * (hs.length - 1);
      const rsH = BOX_TOP + podsH + PAD;
      const depH = BOX_TOP + rsH + PAD;
      nodes.push(
        zone(depId, { x, y }, { width: DEP_W, height: depH }, deployment(item.w), ns.id),
        zone(
          rsId,
          { x: PAD, y: BOX_TOP },
          { width: RS_W, height: rsH },
          replicaSet(item.w, item.pods.length),
          depId,
        ),
      );
      let py = BOX_TOP;
      item.pods.forEach((p, i) => {
        nodes.push(component(p.id, { x: PAD, y: py }, p.data, rsId));
        place(p.id, add(abs, { x: x + PAD * 2, y: y + BOX_TOP * 2 + py }), p.data);
        podY.set(p.id, y + BOX_TOP * 2 + py + hs[i] / 2);
        py += hs[i] + GAP;
      });
      colY[c] += depH + GAP;
    }
  }
  const leftBottom = Math.max(...colY) - GAP;

  // Side cards: level with the pod they point at, never overlapping each other.
  let sideBottom = 0;
  for (const s of ns.side ?? []) {
    const h = cardH(s.id, s.data);
    const want = (podY.get(s.to) ?? BOX_TOP) - h / 2;
    const sy = Math.max(BOX_TOP, want, sideBottom + GAP);
    nodes.push(component(s.id, { x: SIDE_X, y: sy }, s.data, ns.id));
    place(s.id, add(abs, { x: SIDE_X, y: sy }), s.data);
    edges.push(connect(s.id, s.to, [s.from ?? "left", s.into], s.line));
    sideBottom = sy + h;
  }

  const width = hasSide ? NS_W : PAD + cols * DEP_W + (cols - 1) * GAP + PAD;
  const size = { width, height: Math.max(leftBottom, sideBottom) + PAD };
  return { nodes: [zone(ns.id, pos, size, ns.data, parentId), ...nodes], edges, size };
}

/** A "Pods" area: its namespace boxes side by side, left → right. */
function podsArea(id: string, parentId: string, pos: XY, abs: XY, list: NsSpec[], data: ZoneData) {
  const nodes: FlowNode[] = [];
  const edges: ConnectionEdgeType[] = [];
  let x = PAD;
  let bottom = 0;
  for (const ns of list) {
    const box = namespaceBox(ns, id, { x, y: AREA_TOP }, add(abs, { x, y: AREA_TOP }));
    nodes.push(...box.nodes);
    edges.push(...box.edges);
    x += box.size.width + PAD;
    bottom = Math.max(bottom, AREA_TOP + box.size.height);
  }
  const size = { width: x, height: bottom + PAD };
  return { nodes: [zone(id, pos, size, data, parentId), ...nodes], edges, size };
}

const PODS_AREA: ZoneData = {
  variant: "pods",
  title: "Pods",
  summary: "Pods the scheduler placed on this node (plus static pods the kubelet started by itself).",
  commands: ["kubectl get pods -A -o wide --field-selector spec.nodeName=<node>"],
};

/* ======================= Namespaces per node ======================= */

const DEFAULT_NS = nsZone(
  "default",
  "Where pods go without -n. Here: the scheduling examples from the notes.",
);
const KUBE_SYSTEM_NS = nsZone(
  "kube-system",
  "Kubernetes' own pods: DaemonSet pods like kube-proxy and log agents, and extra schedulers.",
);

const KUBE_PROXY_DS = daemonSet(
  "kube-proxy",
  "4/4",
  "Puts one kube-proxy pod on EVERY node. It tolerates every taint (operator: Exists with no key), so even the controlplane and node02 get one.",
  ["tolerations: [{ operator: Exists }] = tolerate everything."],
  "DESIRED in kubectl get ds = number of nodes it may run on.",
);
const LOG_AGENT_DS = daemonSet(
  "log-agent",
  "2/4",
  "A log collector (fluentd) on every node it's ALLOWED on. It has no tolerations, so the controlplane (control-plane taint) and node02 (spray taint) are skipped.",
  ["To run on the controlplane too, add a toleration for node-role.kubernetes.io/control-plane."],
);

const LIMIT_RANGE: ComponentData = {
  kind: "policy",
  title: "LimitRange",
  subtitle: "dev · rules for EACH container",
  facts: [
    { key: "defaultRequest", value: "cpu 100m · 32Mi" },
    { key: "default (limit)", value: "cpu 250m · 64Mi" },
    { key: "min (request)", value: "cpu 50m" },
    { key: "max (limit)", value: "cpu 500m" },
  ],
  summary:
    "Hotel room rules for each container in dev. If a container sets nothing, it gets defaultRequest (reserved) and default (the cap). Anything below min or above max is rejected.",
  points: [
    "defaultRequest → the REQUEST. default → the LIMIT (the name is confusing!).",
    "Applied by the LimitRanger admission plugin when a pod is CREATED. Running pods are not changed.",
  ],
  commands: ["kubectl describe limitrange -n dev"],
  examTrap: "LimitRange = per container. ResourceQuota = the whole namespace's total.",
};

const QUOTA: ComponentData = {
  kind: "policy",
  title: "ResourceQuota",
  subtitle: "dev · total for the namespace",
  facts: [
    { key: "pods", value: "1 / 10" },
    { key: "requests.cpu", value: "100m / 2" },
    { key: "limits.cpu", value: "250m / 4" },
    { key: "requests.memory", value: "32Mi / 4Gi" },
  ],
  summary:
    "The family phone plan: a total for everything in dev. The ResourceQuota admission plugin adds up the pods and rejects a new one that would go over.",
  points: [
    "cpu / memory on their own = requests.cpu / requests.memory.",
    "Checked when objects are CREATED — pods already running are not deleted.",
  ],
  commands: ["kubectl describe resourcequota -n dev   # Used vs Hard"],
  examTrap:
    "Once a quota limits cpu/memory, every new pod MUST set requests (and limits) or it's rejected — unless a LimitRange gives defaults.",
};

const WEBHOOK_SVC: ComponentData = {
  kind: "service",
  title: "image-policy",
  subtitle: "Service · ClusterIP",
  ip: "10.96.30.9",
  facts: [
    { key: "port", value: "443" },
    { key: "targetPort", value: "8443" },
    { key: "selector", value: "app=image-policy" },
  ],
  summary:
    "The address the API server calls for the webhook: image-policy.webhook-system.svc:443. Named in the ValidatingWebhookConfiguration's clientConfig.service.",
  commands: ["kubectl get svc -n webhook-system"],
};

const SCHED_CONFIG: ComponentData = {
  kind: "configmap",
  title: "my-scheduler-config",
  subtitle: "ConfigMap · kube-system",
  facts: [
    { key: "kind", value: "KubeSchedulerConfig." },
    { key: "schedulerName", value: "my-scheduler" },
    { key: "leaderElect", value: "false" },
  ],
  summary:
    "The second scheduler's config file, stored in a ConfigMap and mounted into the pod. profiles[].schedulerName is the name pods must use.",
  points: [
    "One config can hold several profiles (several names), each with plugins turned on/off.",
    "leaderElect: true when you run more than one copy.",
  ],
  commands: ["kubectl get cm my-scheduler-config -n kube-system -o yaml"],
};

const NS_SPECS = {
  w1: [
    {
      id: "w1-ns-default",
      data: DEFAULT_NS,
      items: [
        { type: "pod", pod: P.staticBusybox }, // first: the kubelet's line reaches it without crossing anything
        { type: "deploy", w: BLUE, pods: [P.blueA, P.blueB] },
        { type: "pod", pod: P.nginxCustom },
      ],
    },
    {
      id: "w1-ns-dev",
      data: nsZone(
        "dev",
        "A team namespace with limits: a LimitRange (per container) and a ResourceQuota (total).",
      ),
      items: [{ type: "pod", pod: P.db }],
      side: [
        {
          id: "limitrange",
          data: LIMIT_RANGE,
          to: P.db.id,
          into: { side: "right", at: 30 },
          line: {
            kind: "policy",
            label: "defaults",
            description:
              "LimitRanger (a mutating admission plugin) filled in db's missing requests (100m / 32Mi) and limits (250m / 64Mi) from this LimitRange when db was created.",
          },
        },
        {
          id: "quota",
          data: QUOTA,
          to: P.db.id,
          into: { side: "right", at: 75 },
          line: {
            kind: "policy",
            label: "counted",
            description:
              "The ResourceQuota admission plugin added db's requests and limits to dev's totals. A pod that would go over is rejected: 'exceeded quota'.",
          },
        },
      ],
    },
    {
      id: "w1-ns-kube-system",
      data: KUBE_SYSTEM_NS,
      items: [
        { type: "ds", id: "w1-ds-kube-proxy", data: KUBE_PROXY_DS, pod: P.w1Proxy },
        { type: "ds", id: "w1-ds-log-agent", data: LOG_AGENT_DS, pod: P.w1Log },
      ],
    },
  ],
  w2: [
    { id: "w2-ns-default", data: DEFAULT_NS, items: [{ type: "pod", pod: P.bee }] },
    {
      id: "w2-ns-kube-system",
      data: KUBE_SYSTEM_NS,
      items: [{ type: "ds", id: "w2-ds-kube-proxy", data: KUBE_PROXY_DS, pod: P.w2Proxy }],
    },
  ],
  w3: [
    {
      id: "w3-ns-webhook",
      data: nsZone("webhook-system", "Your own admission webhook server and its Service."),
      items: [{ type: "pod", pod: P.webhook }],
      side: [
        {
          id: "webhook-svc",
          data: WEBHOOK_SVC,
          to: P.webhook.id,
          into: "right",
          line: {
            kind: "traffic",
            label: "→ :8443",
            description:
              "The Service forwards the API server's AdmissionReview call to the webhook pod on 8443.",
          },
        },
      ],
    },
    {
      id: "w3-ns-default",
      data: DEFAULT_NS,
      items: [
        { type: "pod", pod: P.lowPrio },
        { type: "pod", pod: P.elephant },
        { type: "pod", pod: P.mosquito },
        { type: "pod", pod: P.critical },
      ],
    },
    {
      id: "w3-ns-kube-system",
      data: KUBE_SYSTEM_NS,
      items: [
        { type: "ds", id: "w3-ds-kube-proxy", data: KUBE_PROXY_DS, pod: P.w3Proxy },
        { type: "ds", id: "w3-ds-log-agent", data: LOG_AGENT_DS, pod: P.w3Log },
      ],
    },
  ],
} satisfies Record<string, NsSpec[]>;

/* ======================= Control plane ======================= */

const CP_W = 10 + PODS_AREA_W + 10; // 710
const COL_A = 30; // inside the components area
const COL_B = 370;
const STAGE_GAP = 44;

const stages = [
  { id: "stage-queue", data: STAGE_QUEUE },
  { id: "stage-filter", data: STAGE_FILTER },
  { id: "stage-score", data: STAGE_SCORE },
  { id: "stage-bind", data: STAGE_BIND },
];
// Column A: controller-manager on top, then PriorityClasses + the scheduler BELOW kubectl's line
// (which runs straight across at kube-apiserver's height).
const API_Y = 200;
const CM_Y = 45;
const PC_Y = API_Y + 120;
const SCHED_Y = PC_Y + cardH("priorityclasses", PRIORITY_CLASSES) + 60;
const stageTops = stages.map((_, i) =>
  stages.slice(0, i).reduce((y, s) => y + cardH(s.id, s.data) + STAGE_GAP, BOX_TOP),
);
const SCHED_H = stageTops[3] + cardH("stage-bind", STAGE_BIND) + PAD;

const ADM_Y = API_Y + 140;
const CPNODE_Y = ADM_Y + cardH("admission", ADMISSION) + 60;
const MAN_Y = CPNODE_Y + cardH("cp-info", CP_NODE) + 50;
const COMP_H = Math.max(SCHED_Y + SCHED_H, MAN_Y + cardH("cp-manifests", MANIFESTS_CP)) + 30;

const CP_NS: NsSpec = {
  id: "cp-ns-kube-system",
  data: KUBE_SYSTEM_NS,
  items: [
    { type: "pod", pod: P.myScheduler },
    { type: "ds", id: "cp-ds-kube-proxy", data: KUBE_PROXY_DS, pod: P.cpProxy },
  ],
  side: [
    {
      id: "sched-config",
      data: SCHED_CONFIG,
      to: P.myScheduler.id,
      into: { side: "right", at: 25 },
      line: {
        kind: "policy",
        label: "mounted",
        description:
          "The ConfigMap is mounted into the my-scheduler pod as a file, and kube-scheduler starts with --config=<that file>.",
      },
    },
  ],
};

/* ======================= Workers ======================= */

const WORKER_GAP = 70;
const NODE_AREA_W = PAD + WIDE + PAD; // 260
const PODS_X = 10 + NODE_AREA_W + 70; // 340: gap for the kubelet → static pod line
const WORKERS_X = CP_W + 260;

type WorkerSpec = {
  id: string;
  name: string;
  ip: string;
  info: ComponentData;
  ns: NsSpec[];
  staticFile?: boolean;
};

const WORKERS: WorkerSpec[] = [
  {
    id: "w1",
    name: "node01",
    ip: "192.168.1.11",
    info: nodeInfo("node01", [
      { key: "labels", value: "disktype=ssd" },
      { key: "", value: "color=blue" },
      { key: "taints", value: "none" },
      { key: "cpu", value: "4 · requested 3.2" },
      { key: "memory", value: "8Gi · requested 3Gi" },
    ]),
    ns: NS_SPECS.w1,
    staticFile: true,
  },
  {
    id: "w2",
    name: "node02",
    ip: "192.168.1.12",
    info: nodeInfo("node02", [
      { key: "labels", value: "disktype=hdd" },
      { key: "taints", value: "spray=mortein" },
      { key: "", value: ":NoSchedule" },
      { key: "cpu", value: "2 · requested 0.35" },
      { key: "memory", value: "4Gi · requested 0.5Gi" },
    ]),
    ns: NS_SPECS.w2,
  },
  {
    id: "w3",
    name: "node03",
    ip: "192.168.1.13",
    info: nodeInfo("node03", [
      { key: "labels", value: "disktype=hdd" },
      { key: "taints", value: "none" },
      { key: "cpu", value: "2 · requested 1.9" },
      { key: "memory", value: "4Gi · requested 1Gi" },
    ]),
    ns: NS_SPECS.w3,
  },
];

const workerZone = (name: string, ip: string): ZoneData => ({
  variant: "worker",
  title: "Worker Node",
  subtitle: `${name} · ${ip}`,
  summary: `A machine that runs pods. The scheduler decides which pods come here by reading the Node object (${name}): its labels, taints and free resources.`,
  commands: [`kubectl describe node ${name}`],
});

const NODE_AREA: ZoneData = {
  variant: "node-components",
  title: "Node",
  summary: "The Node object the scheduler reads, and the node software that runs what it decides.",
};

function workerNode(spec: WorkerSpec, pos: XY, minWidth = 0) {
  const { id } = spec;
  const ids = {
    info: `${id}-info`,
    kubelet: `${id}-kubelet`,
    runtime: `${id}-runtime`,
    file: `${id}-static-path`,
  };
  const pods = podsArea(
    `${id}-pods`,
    id,
    { x: PODS_X, y: ZONE_HEAD },
    add(pos, { x: PODS_X, y: ZONE_HEAD }),
    spec.ns,
    PODS_AREA,
  );
  const nodeCardsH =
    AREA_TOP +
    [spec.info, ...(spec.staticFile ? [STATIC_PATH_W1] : []), KUBELET, CONTAINERD].length * 50 +
    cardH(`${id}-info`, spec.info) +
    (spec.staticFile ? cardH(`${id}-static-path`, STATIC_PATH_W1) : 0) +
    cardH(`${id}-kubelet`, KUBELET) +
    cardH(`${id}-runtime`, CONTAINERD) -
    35;
  const areaH = Math.max(pods.size.height, nodeCardsH);
  const size = { width: Math.max(minWidth, PODS_X + pods.size.width + 10), height: ZONE_HEAD + areaH + 12 };

  const nodeArea = add(pos, { x: 10, y: ZONE_HEAD });
  let y = AREA_TOP;
  const at = (cid: string, d: ComponentData) => {
    const p = { x: PAD, y };
    place(cid, add(nodeArea, p), d);
    y += cardH(cid, d) + 50;
    return p;
  };
  const infoPos = at(ids.info, spec.info);
  const filePos = spec.staticFile ? at(ids.file, STATIC_PATH_W1) : null;
  const kubeletPos = at(ids.kubelet, KUBELET);
  const runtimePos = at(ids.runtime, CONTAINERD);

  // Animation-only cards in the same spots: a fresh Node card, and node01's static pod folder.
  const area = id as Area;
  const folders = filePos ? [EMPTY_FOLDER, STATIC_FOLDER] : [];
  const nodes: FlowNode[] = [
    zone(id, pos, size, workerZone(spec.name, spec.ip)),
    zone(`${id}-node`, { x: 10, y: ZONE_HEAD }, { width: NODE_AREA_W, height: areaH }, NODE_AREA, id),
    component(ids.info, infoPos, spec.info, `${id}-node`),
    component(fresh(area), infoPos, FRESH_NODES[area], `${id}-node`),
    ...folders.map((f) => component(f.id, filePos!, f.data, `${id}-node`)),
    ...(filePos ? [component(ids.file, filePos, STATIC_PATH_W1, `${id}-node`)] : []),
    component(ids.kubelet, kubeletPos, KUBELET, `${id}-node`),
    component(ids.runtime, runtimePos, CONTAINERD, `${id}-node`),
    ...pods.nodes,
  ];

  const edges: ConnectionEdgeType[] = [
    connect(ids.kubelet, ids.runtime, ["bottom", "top"], {
      kind: "runtime",
      label: "CRI",
      description:
        "kubelet asks containerd to pull images and start the pod's containers, with cgroup limits from limits.cpu / limits.memory.",
    }),
    ...pods.edges,
  ];
  if (filePos) {
    edges.push(
      connect(ids.file, ids.kubelet, ["bottom", "top"], {
        kind: "runtime",
        label: "reads",
        description:
          "The kubelet checks its staticPodPath folder (~every 20s). A new file → start the pod; a changed file → restart it; a deleted file → stop it.",
      }),
      connect(ids.kubelet, P.staticBusybox.id, ["right", "left"], {
        kind: "runtime",
        label: "starts",
        description:
          "The kubelet starts the static pod by itself — the scheduler never sees it. Then it creates a read-only mirror pod in the API server so kubectl can show it.",
        lane: { x: pos.x + 10 + NODE_AREA_W + 35 },
      }),
      ...folders.map((f) =>
        connect(f.id, ids.kubelet, ["bottom", "top"], {
          kind: "runtime",
          label: "reads",
          description:
            "The kubelet checks its staticPodPath folder (~every 20s) and runs the pod files in it.",
        }),
      ),
      // The Static pod animation's pod sits where static-busybox is, so it uses the same lane.
      connect(ids.kubelet, STATIC_WEB.id, ["right", "left"], {
        kind: "runtime",
        label: "starts",
        description: "The kubelet starts the static pod by itself — the scheduler never sees it.",
        lane: { x: pos.x + 10 + NODE_AREA_W + 35 },
      }),
    );
  }
  return { nodes, edges, size };
}

/* ---------- positions ---------- */

const workerLayouts: ReturnType<typeof workerNode>[] = [];
{
  let y = 0;
  for (const w of WORKERS) {
    const layout = workerNode(w, { x: WORKERS_X, y });
    workerLayouts.push(layout);
    y += layout.size.height + WORKER_GAP;
  }
}
const workerTop = (i: number) =>
  workerLayouts.slice(0, i).reduce((y, l) => y + l.size.height + WORKER_GAP, 0);
const WORKERS_H = workerTop(WORKERS.length) - WORKER_GAP;

// Control plane: as tall as it needs, centred on the workers.
const cpPodsLayoutProbe = namespaceBox(CP_NS, "probe", { x: 0, y: 0 }, { x: 0, y: 0 });
const CP_PODS_Y = ZONE_HEAD + COMP_H + PAD;
const CP_H = CP_PODS_Y + AREA_TOP + cpPodsLayoutProbe.size.height + PAD + 12;
const CP_POS: XY = { x: 0, y: Math.max(0, (WORKERS_H - CP_H) / 2) };
const COMP_ABS = add(CP_POS, { x: 10, y: ZONE_HEAD });

ABS.clear(); // the probe filled it with wrong positions; lay out for real below
const WORKER_W = Math.max(...workerLayouts.map((l) => l.size.width));
const workers = WORKERS.map((w, i) => workerNode(w, { x: WORKERS_X, y: workerTop(i) }, WORKER_W));
const cpPods = podsArea(
  "cp-pods",
  "cp",
  { x: 10, y: CP_PODS_Y },
  add(CP_POS, { x: 10, y: CP_PODS_Y }),
  [CP_NS],
  {
    variant: "pods",
    title: "Pods",
    summary:
      "Pods on the control plane machine. The control plane parts are static pods (see the manifests card); here: a second scheduler and kube-proxy.",
  },
);

/* ---------- the animations' example boxes ---------- */

// Each animation's boxes go side by side from the left of a Pods area (whose normal content is
// hidden while it plays). Different animations reuse the same spots: only one plays at a time.
const AREA_ABS: Record<Area, XY> = {
  cp: add(CP_POS, { x: 10, y: CP_PODS_Y }),
  w1: { x: WORKERS_X + PODS_X, y: workerTop(0) + ZONE_HEAD },
  w2: { x: WORKERS_X + PODS_X, y: workerTop(1) + ZONE_HEAD },
  w3: { x: WORKERS_X + PODS_X, y: workerTop(2) + ZONE_HEAD },
};
const examples = { nodes: [] as FlowNode[], edges: [] as ConnectionEdgeType[] };
for (const boxes of Object.values(EXAMPLE_BOXES) as ExampleBox[][]) {
  const nextX: Partial<Record<Area, number>> = {};
  for (const { area, ns } of boxes) {
    const x = nextX[area] ?? PAD;
    const pos = { x, y: AREA_TOP };
    const b = namespaceBox(ns, `${area}-pods`, pos, add(AREA_ABS[area], pos));
    examples.nodes.push(...b.nodes);
    examples.edges.push(...b.edges);
    nextX[area] = x + b.size.width + PAD;
  }
}

const CP_ZONE: ZoneData = {
  variant: "control-plane",
  title: "Control Plane",
  subtitle: "controlplane · 192.168.1.10",
  summary:
    "Where scheduling is decided. kube-apiserver checks and stores the pod, kube-scheduler picks a node, controllers create pods for Deployments and DaemonSets.",
  commands: ["kubectl get pods -n kube-system"],
};

const COMP_AREA: ZoneData = {
  variant: "cp-components",
  title: "Control plane components",
  summary: "Static pods started by this machine's kubelet from /etc/kubernetes/manifests.",
};

const cpCard = (id: string, pos: XY, d: ComponentData, parent = "cp-components") => {
  place(
    id,
    add(parent === "cp-components" ? COMP_ABS : add(COMP_ABS, { x: COL_A - PAD, y: SCHED_Y }), pos),
    d,
  );
  return component(id, pos, d, parent);
};

const controlPlane: FlowNode[] = [
  zone("cp", CP_POS, { width: CP_W, height: CP_H }, CP_ZONE),
  zone("cp-components", { x: 10, y: ZONE_HEAD }, { width: PODS_AREA_W, height: COMP_H }, COMP_AREA, "cp"),
  cpCard("priorityclasses", { x: COL_A, y: PC_Y }, PRIORITY_CLASSES),
  zone(
    "scheduler",
    { x: COL_A - PAD, y: SCHED_Y },
    { width: RS_W, height: SCHED_H },
    SCHEDULER_ZONE,
    "cp-components",
  ),
  ...stages.map((s, i) => cpCard(s.id, { x: PAD, y: stageTops[i] }, s.data, "scheduler")),
  cpCard("controller", { x: COL_A, y: CM_Y }, CONTROLLER_MANAGER),
  cpCard("etcd", { x: COL_B, y: 45 }, ETCD),
  cpCard("apiserver", { x: COL_B, y: API_Y }, API_SERVER),
  cpCard("admission", { x: COL_B, y: ADM_Y }, ADMISSION),
  cpCard("cp-info", { x: COL_B, y: CPNODE_Y }, CP_NODE),
  cpCard(fresh("cp"), { x: COL_B, y: CPNODE_Y }, FRESH_NODES.cp), // animations only
  cpCard("cp-manifests", { x: COL_B, y: MAN_Y }, MANIFESTS_CP),
  ...cpPods.nodes,
];

const abs = (id: string) => {
  const a = ABS.get(id);
  if (!a) throw new Error(`no position for ${id}`);
  return a;
};
const API = () => abs("apiserver");
const LANE = {
  queue: COMP_ABS.x + 310,
  bind: COMP_ABS.x + 330,
  controller: COMP_ABS.x + 345,
};

const controlPlaneEdges: ConnectionEdgeType[] = [
  connect("kubectl", "apiserver", ["right", "left"], {
    kind: "request",
    label: "HTTPS :6443",
    description: "kubectl apply / run / create sends the pod (or Deployment, DaemonSet…) to the API server.",
  }),
  connect("apiserver", "etcd", ["top", "bottom"], {
    kind: "storage",
    label: "save",
    description:
      "After admission, the pod is saved in etcd — with an EMPTY nodeName. That's what 'not scheduled yet' means.",
  }),
  connect("apiserver", "admission", ["bottom", "top"], {
    kind: "request",
    label: "every write",
    description:
      "After authentication and authorization, every create/update goes through the admission plugins: first all mutating (may change it), then all validating (yes/no).",
  }),
  connect("priorityclasses", "stage-queue", ["bottom", "top"], {
    kind: "policy",
    label: "priority value",
    description:
      "The Priority admission plugin turned the pod's priorityClassName into spec.priority. PrioritySort uses that number to order the queue.",
  }),
  connect("apiserver", "stage-queue", [{ side: "left", at: 72 }, "right"], {
    kind: "watch",
    label: "watch: no nodeName",
    description:
      "The scheduler watches the API server for pods with an empty nodeName and schedulerName: default-scheduler. Each one joins the queue.",
    lane: { x: LANE.queue },
    labelAt: "target", // the middle of this line is beside PriorityClasses
  }),
  connect("stage-queue", "stage-filter", ["bottom", "top"], {
    kind: "pipeline",
    label: "next pod",
    description: "The pod at the front of the queue (highest priority) goes to Filter.",
  }),
  connect("stage-filter", "stage-score", ["bottom", "top"], {
    kind: "pipeline",
    label: "nodes that pass",
    description:
      "Only nodes that passed EVERY filter plugin are scored. None passed → PostFilter tries preemption.",
  }),
  connect("stage-score", "stage-bind", ["bottom", "top"], {
    kind: "pipeline",
    label: "best node",
    description: "The node with the highest total score wins (ties: random).",
  }),
  connect("stage-bind", "apiserver", ["right", { side: "left", at: 90 }], {
    kind: "request",
    label: "Binding",
    description:
      "DefaultBinder POSTs a Binding (pod → node). The API server saves nodeName in etcd. The scheduler is done.",
    lane: { x: LANE.bind },
    labelAt: "source",
  }),
  connect("controller", "apiserver", ["right", { side: "left", at: 15 }], {
    kind: "watch",
    label: "watch",
    description:
      "The DaemonSet and ReplicaSet controllers watch their objects and create pods through the API server. Those pods then go through the scheduler like any other.",
    lane: { x: LANE.controller },
  }),
  ...["cp-info", fresh("cp")].map((target) =>
    connect("cp-manifests", target, ["top", "bottom"], {
      kind: "runtime",
      label: "kubelet runs these",
      description:
        "The controlplane's kubelet reads /etc/kubernetes/manifests and runs the API server, etcd, scheduler and controller-manager as static pods on this node.",
    }),
  ),
  ...cpPods.edges,
];

/* ---------- lines between the control plane and the workers ---------- */

// Into the RIGHT side of kube-apiserver, top → bottom: node01, node02, node03 kubelets, my-scheduler.
const GAP_X = (n: number) => CP_POS.x + CP_W + n; // lanes in the gap between control plane and workers
const kubeletLanes = [GAP_X(200), GAP_X(160), GAP_X(120)];

const crossEdges: ConnectionEdgeType[] = [
  ...WORKERS.map((w, i) =>
    connect(
      `${w.id}-kubelet`,
      "apiserver",
      ["left", { side: "right", at: 20 + 20 * i }],
      {
        kind: "watch",
        label: i === 0 ? "watch: pods for node01" : `watch: ${w.name}`,
        description: `${w.name}'s kubelet watches for pods whose nodeName is ${w.name}, starts them, and reports status (Running, OOMKilled…). It also creates mirror pods for its static pods.`,
        lane: { x: kubeletLanes[i] },
      },
      { twoWay: true },
    ),
  ),
  connect(
    P.myScheduler.id,
    "apiserver",
    [
      { side: "right", at: 88 },
      { side: "right", at: 82 },
    ],
    {
      kind: "watch",
      label: "watch: my-scheduler",
      labelAt: "source", // the gap's middle is taken by the kubelet labels
      description:
        "my-scheduler watches for unscheduled pods with schedulerName: my-scheduler and binds them, exactly like the default scheduler does for the rest.",
      lane: { x: GAP_X(40) },
    },
  ),
  // Admission → webhook on node03: down the gap, along the space between node02 and node03, then
  // into the Service's top. (The webhook animation's Service sits in the same spot.)
  ...["webhook-svc", WEBHOOK.svc.id].map((target) => {
    const adm = abs("admission");
    const svc = abs(target);
    const between = workerTop(2) - WORKER_GAP / 2;
    return connect("admission", target, [{ side: "right", at: 85 }, "top"], {
      kind: "request",
      label: "HTTPS · AdmissionReview",
      description:
        "The API server calls your webhook's Service for every matching request: mutating webhooks first (they may send back changes), then validating ones (allowed: true/false).",
      via: [
        { x: GAP_X(80), y: adm.y + adm.h * 0.85 },
        { x: GAP_X(80), y: between },
        { x: svc.x + svc.w / 2, y: between },
      ],
    });
  }),
  // The second-scheduler animation's my-scheduler sits where the diagram's one is.
  connect(
    SECOND.scheduler.id,
    "apiserver",
    [
      { side: "right", at: 88 },
      { side: "right", at: 82 },
    ],
    {
      kind: "watch",
      label: "watch: my-scheduler",
      labelAt: "source",
      description:
        "my-scheduler watches for unscheduled pods with schedulerName: my-scheduler and binds them.",
      lane: { x: GAP_X(40) },
    },
  ),
];

/* ======================= Export ======================= */

const kubectl = component("kubectl", { x: -270, y: API().y + 4 }, KUBECTL);

export const schedulingEdges: ConnectionEdgeType[] = [
  ...controlPlaneEdges,
  ...workers.flatMap((w) => w.edges),
  ...crossEdges,
  ...examples.edges,
];

export const schedulingNodes: FlowNode[] = withHandles(
  [kubectl, ...controlPlane, ...workers.flatMap((w) => w.nodes), ...examples.nodes],
  schedulingEdges,
);

export const schedulingSections: SectionFilter[] = [
  { id: "control-plane", label: "Control plane + kubectl", rootIds: ["cp", "kubectl"] },
  { id: "node01", label: "node01 (ssd, blue)", rootIds: ["w1"] },
  { id: "node02", label: "node02 (tainted)", rootIds: ["w2"] },
  { id: "node03", label: "node03 (small, full)", rootIds: ["w3"] },
];
