import type { Walkthrough, WalkthroughStep as Step } from "@/lib/types";
import {
  ADMISSION_POD,
  AFFINITY,
  BIND,
  BLUE_DEPLOY,
  EMPTY_FOLDER,
  EXAMPLE_BOXES,
  EXPORTER,
  FRESH,
  LABELS,
  PRIORITY,
  QUOTA,
  RESOURCES,
  SECOND,
  SELECTOR_POD,
  SHOP_DEPLOY,
  STATIC_FOLDER,
  STATIC_WEB,
  TAINT,
  WEBHOOK,
  exporterDs,
  fresh,
  idsOf,
  type ExampleName,
} from "./examples";

/*
 * One animation per Scheduling topic, each with its own real-world example.
 * Every animation starts on an EMPTY cluster and only shows what its steps create
 * (examples live in data/scheduling/examples.ts) — nothing from the normal diagram or from
 * another animation.
 */

type W = "w1" | "w2" | "w3";
const NODE = { w1: "node01", w2: "node02", w3: "node03" };
const SCHED = ["stage-queue", "stage-filter", "stage-score", "stage-bind"];
const E = {
  send: "kubectl->apiserver",
  save: "apiserver->etcd",
  adm: "apiserver->admission",
  watch: "apiserver->stage-queue",
  prio: "priorityclasses->stage-queue",
  qf: "stage-queue->stage-filter",
  fs: "stage-filter->stage-score",
  sb: "stage-score->stage-bind",
  bind: "stage-bind->apiserver",
  ctrl: "controller->apiserver",
  kubelet: (w: W | "cp") => `${w}-kubelet->apiserver`,
  cri: (w: W) => `${w}-kubelet->${w}-runtime`,
};
const each = (ids: string[], value: string) => Object.fromEntries(ids.map((id) => [id, value]));

/** The intro card shown before step 1: what we'll do, and the real-world example. */
const INTROS: Record<ExampleName, Walkthrough["intro"]> = {
  binding: {
    goal: "See how a pod gets its node WITHOUT the scheduler: by writing nodeName yourself, or by sending a Binding object.",
    example:
      "The scheduler is down (common in exam labs). Pod web gets nodeName: node03 in its YAML. Pod api, already stuck Pending, is bound to node01 with a Binding.",
  },
  labels: {
    goal: "Learn how labels tag objects and how selectors pick them — the same way kubectl, ReplicaSets and Services find their pods.",
    example:
      "An online shop in namespace shop: a backend pod, a frontend Deployment with 2 pods, and a frontend Service.",
  },
  taints: {
    goal: "See how a taint keeps pods OFF a node, how a toleration lets one pod in, and how NoExecute throws running pods out.",
    example:
      "node02 gets the bug spray taint spray=mortein:NoSchedule. Pod mosquito has no toleration; pod bee has one. Then node03 gets a NoExecute taint.",
  },
  selector: {
    goal: "Pin a pod to a node by label with nodeSelector — the simplest way to choose a node — and see what happens when no node matches.",
    example:
      "node01 is the biggest machine, labelled size=Large. A heavy data-processor job asks for size=Large.",
  },
  affinity: {
    goal: "Use node affinity: a REQUIRED rule (a must, checked in Filter) and a PREFERRED rule (a wish with a weight, used in Score).",
    example:
      "Exam task: Deployment blue must run only on node01 (color=blue). Then a cache pod that would LIKE an hdd node.",
  },
  resources: {
    goal: "See how resource requests decide WHERE a pod fits, and what limits do when a container uses too much.",
    example:
      "A video encoder asks for 3 CPU — only node01 has room. Pod elephant has a 20Mi memory limit but uses 150Mi → OOMKilled, then we fix it.",
  },
  quota: {
    goal: "Give a namespace a budget (ResourceQuota) and default sizes (LimitRange), and watch the API server accept or reject pods.",
    example:
      "Team dev shares the cluster: at most 2 pods and 1 CPU. app-1 is rejected until a LimitRange adds defaults; app-3 goes over the budget.",
  },
  daemonset: {
    goal: "Run one copy of a pod on every node with a DaemonSet, and see how taints and tolerations decide which nodes count.",
    example:
      "A monitoring agent, node-exporter, on every node: first the 3 workers, then the controlplane too.",
  },
  static: {
    goal: "Run a pod with only the kubelet and a file — no API server, no scheduler — and learn the right way to delete it.",
    example:
      "On node01, the file static-web.yaml in /etc/kubernetes/manifests becomes the pod static-web-node01.",
  },
  priority: {
    goal: "Give pods an importance with PriorityClasses, and watch a high-priority pod push a low-priority one out (preemption).",
    example:
      "node03 is full with batch-job (low-priority). critical-app is stuck Pending, so we recreate it with high-priority.",
  },
  second: {
    goal: "Run a second scheduler next to the default one, and send a pod to it with schedulerName.",
    example:
      "my-scheduler runs as a pod in kube-system with its own ConfigMap. Pod web-custom asks for it by name.",
  },
  admission: {
    goal: "Follow a request through the API server's gates (authN → authZ → admission) and turn on a built-in admission plugin.",
    example:
      "A developer deploys into namespace blue, which doesn't exist yet. We enable NamespaceAutoProvision so it is created for them.",
  },
  webhook: {
    goal: "Build your own admission control end to end: a MUTATING webhook that changes pods and a VALIDATING webhook that can reject them.",
    example:
      "Security rules: every pod gets a team label, and images must come from registry.internal. nginx from Docker Hub is rejected; the internal image runs.",
  },
};

/** An animation: its examples, a fresh empty cluster, an intro, numbered steps. */
function story(
  title: string,
  command: string,
  example: ExampleName,
  steps: Step[],
  folder = EMPTY_FOLDER.id,
): Walkthrough {
  return {
    title,
    command,
    intro: INTROS[example],
    only: [...FRESH.only, folder, ...idsOf(EXAMPLE_BOXES[example])],
    hides: FRESH.hides,
    steps: steps.map((s, i) => ({ ...s, title: `${i + 1} · ${s.title}` })),
  };
}

/* ---------- steps every pod goes through ---------- */

const sends = (title: string, text: string, lines: string[], more: Partial<Step> = {}): Step => ({
  title,
  text,
  nodes: ["kubectl", "apiserver"],
  edges: [E.send],
  callouts: { kubectl: lines },
  ...more,
});

const saved = (path: string): Step => ({
  title: "Checked, then saved with no node",
  text: "Login (authN), permission (authZ) and admission checks pass. The pod is saved in etcd with an empty nodeName, so it is Pending.",
  nodes: ["apiserver", "admission", "etcd"],
  edges: [E.adm, E.save],
  callouts: { etcd: [`PUT /registry/pods/${path}`, 'nodeName: ""  → Pending'] },
});

const queued = (name: string): Step => ({
  title: "The scheduler picks it up",
  text: "The scheduler watches for pods with no nodeName. The new pod joins its queue.",
  nodes: ["apiserver", "stage-queue"],
  edges: [E.watch],
  callouts: { "stage-queue": [`event: ADDED pod ${name}`, "→ next: Filter"] },
});

const filter = (title: string, text: string, lines: string[]): Step => ({
  title,
  text,
  nodes: ["stage-queue", "stage-filter"],
  zoom: ["stage-filter"],
  edges: [E.qf],
  callouts: { "stage-filter": lines },
});

const bound = (pods: string[], lines: string[], create = pods): Step => ({
  title: "Score, then Bind",
  text: "Score ranks the nodes that passed. Bind sends a Binding and the API server saves nodeName. Now the pod belongs to that node (still Pending). The scheduler starts nothing.",
  nodes: ["stage-score", "stage-bind", "apiserver", ...pods],
  zoom: ["stage-score", "stage-bind"],
  edges: [E.fs, E.sb, E.bind],
  creates: create,
  status: each(pods, "Pending"),
  callouts: { "stage-bind": lines },
});

const runs = (w: W, pods: string[], callouts: Record<string, string[]>, zoom?: string[]): Step => ({
  title: `kubelet on ${NODE[w]} starts it`,
  text: `${NODE[w]}'s kubelet sees a pod with its node name, asks containerd to start the containers, and reports Running.`,
  nodes: [`${w}-kubelet`, `${w}-runtime`, ...pods],
  zoom: zoom ?? [`${w}-kubelet`, ...pods],
  edges: [E.kubelet(w), E.cri(w)],
  reverse: [E.kubelet(w)],
  status: each(pods, "Running"),
  callouts,
});

/** Bind + start in one step (for a second pod, once the full path was shown). */
const lands = (w: W, pod: string, title: string, text: string, lines: string[], create = [pod]): Step => ({
  title,
  text,
  nodes: [`${w}-kubelet`, pod],
  zoom: [`${w}-kubelet`, pod],
  edges: [E.bind, E.kubelet(w)],
  reverse: [E.kubelet(w)],
  creates: create,
  status: { [pod]: "Running" },
  callouts: { [pod]: lines },
});

/* ======================= 1. Node binding (manual scheduling) ======================= */

const NODE_BINDING = story(
  "Node binding",
  "kubectl apply -f web.yaml   # spec.nodeName: node03 — no scheduler",
  "binding",
  [
    {
      title: "No scheduler → stuck Pending",
      text: "Every pod needs a nodeName; normally the scheduler fills it in. In this story the scheduler is down (common in exam labs), so api is saved with no node and nobody picks it up. kubectl describe shows NO events.",
      nodes: ["kubectl", "apiserver", "etcd"],
      edges: [E.send, E.save],
      callouts: { kubectl: ["$ kubectl run api --image=nginx"], etcd: ['api · nodeName: ""  → Pending'] },
    },
    sends(
      "Fix 1: write nodeName yourself",
      "For a NEW pod, put spec.nodeName in the YAML. It can only be set when the pod is created. The scheduler is skipped completely.",
      [
        "# web.yaml",
        "apiVersion: v1",
        "kind: Pod",
        "metadata:",
        "  name: web",
        "spec:",
        "  nodeName: node03",
        "  containers:",
        "  - name: nginx",
        "    image: nginx",
        "$ kubectl apply -f web.yaml",
      ],
    ),
    {
      title: "Saved already bound",
      text: "web is saved with nodeName: node03, so it belongs to node03 at once (still Pending). No Filter ran: nobody checked taints or free CPU.",
      nodes: ["apiserver", "etcd", BIND.web.id],
      zoom: ["apiserver", "etcd"],
      edges: [E.save],
      creates: [BIND.web.id],
      status: { [BIND.web.id]: "Pending" },
      callouts: { etcd: ["web · nodeName: node03 ✓", "no scheduler needed"] },
    },
    runs("w3", [BIND.web.id], { [BIND.web.id]: ["Running on node03"] }),
    {
      title: "Fix 2: a Binding for a Pending pod",
      text: "api already exists, and nodeName can't be edited on a pod. Instead, POST a Binding object to the pod — exactly what the scheduler's Bind step does.",
      nodes: ["kubectl", "apiserver", "etcd", BIND.api.id],
      zoom: ["kubectl", "apiserver", "etcd"],
      edges: [E.send, E.save],
      creates: [BIND.api.id],
      status: { [BIND.api.id]: "Pending" },
      callouts: {
        kubectl: [
          "# binding.yaml",
          "apiVersion: v1",
          "kind: Binding",
          "metadata:",
          "  name: api",
          "target:",
          "  apiVersion: v1",
          "  kind: Node",
          "  name: node01",
          "$ curl -X POST --data-binary @binding.yaml \\",
          "    -H 'Content-Type: application/yaml' \\",
          "    $SERVER/api/v1/namespaces/default/pods/api/binding",
        ],
        etcd: ["api · nodeName: node01"],
      },
    },
    runs("w1", [BIND.api.id], { [BIND.api.id]: ["Running on node01"] }),
  ],
);

/* ======================= 2. Labels & selectors ======================= */

const { backend, frontA, frontB, svc } = LABELS;
const LABELS_AND_SELECTORS = story(
  "Labels & selectors",
  "kubectl get pods --selector app=shop,tier=frontend",
  "labels",
  [
    {
      title: "Run a pod with labels",
      text: "Real world: an online shop. Labels are sticky notes on an object — key=value pairs you choose. backend gets app=shop and tier=backend. (The scheduler places it as usual: node01 here.)",
      nodes: ["kubectl", "apiserver", backend.id],
      zoom: [backend.id],
      edges: [E.send],
      creates: [backend.id],
      status: { [backend.id]: "Running" },
      callouts: {
        [backend.id]: ["$ kubectl run backend --image=shop/api \\", "    --labels=app=shop,tier=backend"],
      },
    },
    {
      title: "A Deployment finds its pods by label",
      text: "The Deployment's selector must match its pod template's labels. Its ReplicaSet counts pods with those labels: 0 of 2, so it makes 2.",
      nodes: ["kubectl", "apiserver", "controller"],
      edges: [E.send, E.ctrl],
      reverse: [E.ctrl],
      callouts: {
        kubectl: [
          "# frontend.yaml",
          "apiVersion: apps/v1",
          "kind: Deployment",
          "metadata:",
          "  name: frontend",
          "spec:",
          "  replicas: 2",
          "  selector:",
          "    matchLabels:",
          "      app: shop",
          "      tier: frontend",
          "  template:",
          "    metadata:",
          "      labels:          # must match the selector",
          "        app: shop",
          "        tier: frontend",
          "    spec:",
          "      containers:",
          "      - name: nginx",
          "        image: nginx",
          "$ kubectl apply -f frontend.yaml",
        ],
        controller: ["ReplicaSet: pods with these labels?", "0 of 2 → create 2"],
      },
    },
    {
      title: "2 pods, labels from the template",
      text: "The ReplicaSet makes 2 pods; the scheduler places them and the kubelet starts them. Each pod gets the template's labels.",
      nodes: [frontA.id, frontB.id],
      zoom: [SHOP_DEPLOY],
      edges: [],
      creates: [SHOP_DEPLOY],
      status: each([frontA.id, frontB.id], "Running"),
      callouts: { [frontA.id]: ["labels copied from the template"] },
    },
    {
      title: "Select with kubectl",
      text: "--selector (or -l) keeps only objects whose labels match. A comma means AND: app=shop,tier=frontend → 2 pods.",
      nodes: [backend.id, frontA.id, frontB.id],
      zoom: ["ex-shop-ns"],
      edges: [],
      callouts: {
        [backend.id]: [
          "$ kubectl get pods -l app=shop",
          "  → all 3 pods",
          "$ kubectl get pods -l app=shop,tier=frontend",
          "  → only the 2 frontend pods",
        ],
      },
    },
    {
      title: "A Service selects the same way",
      text: "The Service sends traffic to pods with tier=frontend, so backend isn't picked. ReplicaSets, Services and NetworkPolicies all find pods by label.",
      nodes: [svc.id, frontA.id, frontB.id],
      zoom: [svc.id, frontA.id],
      edges: [`${svc.id}->${frontA.id}`],
      creates: [svc.id],
      callouts: {
        [svc.id]: [
          "# frontend Service",
          "spec:",
          "  selector:",
          "    tier: frontend",
          "→ endpoints: frontend pods only",
        ],
      },
    },
    {
      title: "Labels vs annotations",
      text: "Annotations are notes for people and tools (build version, contact). They can't be used in a selector.",
      nodes: [backend.id],
      zoom: [backend.id],
      edges: [],
      callouts: {
        [backend.id]: [
          "metadata:",
          "  labels:",
          "    app: shop           # selectable",
          "  annotations:",
          "    contact: team@shop  # NOT selectable",
        ],
      },
    },
  ],
);

/* ======================= 3. Taints & tolerations ======================= */

const { mosquito, bee } = TAINT;
const TAINTS = story(
  "Taints & tolerations",
  "kubectl taint nodes node02 spray=mortein:NoSchedule",
  "taints",
  [
    {
      title: "Taint node02",
      text: "Real world: keep a special node (a GPU node, a team's own node) for some pods only. Like bug spray: bugs without a pass stay away.",
      nodes: ["kubectl", "apiserver", fresh("w2")],
      zoom: [fresh("w2")],
      edges: [E.send],
      callouts: {
        [fresh("w2")]: [
          "$ kubectl taint nodes node02 \\",
          "    spray=mortein:NoSchedule",
          "→ a 'keep out' sign on the door",
        ],
      },
    },
    sends("mosquito has no toleration", "A normal pod with no pass for the taint.", [
      "$ kubectl run mosquito --image=nginx",
      "# no tolerations",
    ]),
    filter(
      "Filter: TaintToleration says no",
      "The TaintToleration plugin crosses out every node with a taint the pod doesn't tolerate.",
      ["controlplane ✗ control-plane taint", "node02 ✗ untolerated spray=mortein", "node01 ✓  node03 ✓"],
    ),
    bound([mosquito.id], ["Score: node03 wins", "Binding mosquito → node03"]),
    runs("w3", [mosquito.id], { [mosquito.id]: ["Running on node03"] }),
    sends("bee has the pass (a toleration)", "key, value AND effect must all match the taint.", [
      "# bee.yaml",
      "apiVersion: v1",
      "kind: Pod",
      "metadata:",
      "  name: bee",
      "spec:",
      "  containers:",
      "  - name: nginx",
      "    image: nginx",
      "  tolerations:",
      '  - key: "spray"',
      '    operator: "Equal"',
      '    value: "mortein"',
      '    effect: "NoSchedule"',
      "$ kubectl apply -f bee.yaml",
    ]),
    filter(
      "node02 passes Filter now",
      "A toleration ALLOWS node02; it doesn't FORCE it. bee could land on node01 or node03 too. To force it, add node affinity as well.",
      ["node02 ✓ bee tolerates spray=mortein", "node01 ✓  node03 ✓", "→ Score picked node02 this time"],
    ),
    lands(
      "w2",
      bee.id,
      "bee runs on node02",
      "Bind writes nodeName: node02 and node02's kubelet starts it.",
      ["Running on node02"],
    ),
    {
      title: "NoExecute also evicts",
      text: "NoSchedule only blocks NEW pods. NoExecute also throws out RUNNING pods that don't tolerate it. (Remove a taint with a minus at the end: …:NoExecute-)",
      nodes: [fresh("w3"), mosquito.id],
      zoom: [fresh("w3"), mosquito.id],
      edges: [],
      status: { [mosquito.id]: "Evicted" },
      removes: [mosquito.id],
      callouts: {
        [fresh("w3")]: ["$ kubectl taint nodes node03 \\", "    spray=mortein:NoExecute"],
        [mosquito.id]: ["no toleration → evicted"],
      },
    },
  ],
);

/* ======================= 4. nodeSelector ======================= */

const NODE_SELECTOR = story("Node selector", "kubectl label nodes node01 size=Large", "selector", [
  {
    title: "Label the big node",
    text: "Real world: node01 is the biggest machine and a heavy data job must run there. First give the node a label.",
    nodes: ["kubectl", "apiserver", fresh("w1")],
    zoom: [fresh("w1")],
    edges: [E.send],
    callouts: { [fresh("w1")]: ["$ kubectl label nodes node01 size=Large", "→ labels: + size=Large"] },
  },
  sends("The pod asks for size=Large", "The pod says which label its node must have.", [
    "# data-processor.yaml",
    "apiVersion: v1",
    "kind: Pod",
    "metadata:",
    "  name: data-processor",
    "spec:",
    "  containers:",
    "  - name: data-processor",
    "    image: data-processor",
    "  nodeSelector:",
    "    size: Large",
    "$ kubectl apply -f data-processor.yaml",
  ]),
  saved("default/data-processor"),
  queued("data-processor"),
  filter(
    "Filter: only node01 has the label",
    "nodeSelector is checked in Filter. A node without the label is crossed out.",
    ["node01 ✓ size=Large", "node02 ✗ no size label", "node03 ✗ no size label", "controlplane ✗ taint"],
  ),
  bound([SELECTOR_POD.id], ["Binding data-processor → node01"]),
  runs("w1", [SELECTOR_POD.id], { [SELECTOR_POD.id]: ["Running on node01"] }),
  {
    title: "No match → Pending forever",
    text: "Ask for a label no node has and the pod waits forever. nodeSelector also can't say 'Large OR Medium' or 'NOT Small' — use node affinity for that.",
    nodes: ["stage-filter"],
    zoom: ["stage-filter"],
    edges: [E.qf],
    callouts: {
      "stage-filter": [
        "report: nodeSelector size=Huge",
        "0/4 nodes are available:",
        "didn't match node selector",
      ],
    },
  },
]);

/* ======================= 5. Node affinity ======================= */

const { blueA, blueB, cache } = AFFINITY;
const NODE_AFFINITY = story(
  "Node affinity",
  "kubectl apply -f blue.yaml   # required node affinity in the pod template",
  "affinity",
  [
    {
      title: "Label node01 color=blue",
      text: "Real world (exam task): Deployment blue must run only on node01.",
      nodes: ["kubectl", "apiserver", fresh("w1")],
      zoom: [fresh("w1")],
      edges: [E.send],
      callouts: { [fresh("w1")]: ["$ kubectl label nodes node01 color=blue"] },
    },
    sends(
      "A Deployment with REQUIRED affinity",
      "Affinity goes in the POD TEMPLATE. 'required…' is a MUST, checked in Filter.",
      [
        "$ kubectl create deployment blue --image=nginx \\",
        "    --replicas=2 --dry-run=client -o yaml > blue.yaml",
        "# blue.yaml: add affinity to the pod template",
        "spec:",
        "  template:",
        "    spec:",
        "      affinity:",
        "        nodeAffinity:",
        "          requiredDuringSchedulingIgnoredDuringExecution:",
        "            nodeSelectorTerms:",
        "            - matchExpressions:",
        "              - key: color",
        "                operator: In",
        "                values:",
        "                - blue",
        "$ kubectl apply -f blue.yaml",
      ],
      { nodes: ["kubectl", "apiserver", "etcd"], edges: [E.send, E.save] },
    ),
    {
      title: "The ReplicaSet makes 2 pods",
      text: "Each pod gets the template, affinity included.",
      nodes: ["controller", "apiserver"],
      edges: [E.ctrl],
      reverse: [E.ctrl],
      callouts: { controller: ["ReplicaSet blue-6c9f7b: 0 of 2", "→ create 2 pods"] },
    },
    filter(
      "Filter: a MUST",
      "Only nodes whose labels match pass. Operators: In, NotIn, Exists, DoesNotExist, Gt, Lt.",
      ["node01 ✓ color=blue", "node02 ✗ no color=blue", "node03 ✗ no color=blue", "controlplane ✗ taint"],
    ),
    bound([blueA.id, blueB.id], ["blue-…-k2m8x → node01", "blue-…-p9z4q → node01"], [BLUE_DEPLOY]),
    runs("w1", [blueA.id, blueB.id], { [blueA.id]: ["Running on node01"] }, ["w1-kubelet", BLUE_DEPLOY]),
    sends("A pod with a PREFERRED rule", "'preferred…' is a WISH with a weight (1–100).", [
      "# cache.yaml",
      "apiVersion: v1",
      "kind: Pod",
      "metadata:",
      "  name: cache",
      "spec:",
      "  containers:",
      "  - name: redis",
      "    image: redis",
      "  affinity:",
      "    nodeAffinity:",
      "      preferredDuringSchedulingIgnoredDuringExecution:",
      "      - weight: 50",
      "        preference:",
      "          matchExpressions:",
      "          - key: disktype",
      "            operator: In",
      "            values:",
      "            - hdd",
      "$ kubectl apply -f cache.yaml",
    ]),
    {
      title: "Score: the wish adds points",
      text: "A preferred rule never crosses a node out — it only adds points in Score. If no node matched, the pod would still run somewhere.",
      nodes: ["stage-filter", "stage-score"],
      edges: [E.fs],
      callouts: {
        "stage-filter": ["node01 ✓ node02 ✓ node03 ✓", "(no MUST rules)"],
        "stage-score": ["node03 +50 (disktype=hdd)", "node01, node02 +0", "→ node03 wins"],
      },
    },
    lands("w3", cache.id, "cache runs on node03", "Bind writes nodeName: node03 and its kubelet starts it.", [
      "Running on node03",
    ]),
    {
      title: "…IgnoredDuringExecution",
      text: "Remove the label from node01 and blue's pods STAY. Affinity is only checked when a pod is scheduled.",
      nodes: [fresh("w1"), blueA.id],
      zoom: [fresh("w1"), blueA.id],
      edges: [],
      callouts: {
        [fresh("w1")]: ["$ kubectl label nodes node01 color-"],
        [blueA.id]: ["still Running here"],
      },
    },
  ],
);

/* ======================= 6. Resource requests & limits ======================= */

const { encoder, elephant } = RESOURCES;
const RESOURCE_REQUESTS = story(
  "Resource requests",
  "kubectl apply -f video-encoder.yaml   # requests cpu: 3",
  "resources",
  [
    sends(
      "A pod asks for 3 CPU",
      "Real world: a video encoder. requests = what to RESERVE on a node. limits = the most it may use.",
      [
        "# video-encoder.yaml",
        "apiVersion: v1",
        "kind: Pod",
        "metadata:",
        "  name: video-encoder",
        "spec:",
        "  containers:",
        "  - name: ffmpeg",
        "    image: ffmpeg",
        "    resources:",
        "      requests:        # reserved on the node",
        '        cpu: "3"',
        "        memory: 2Gi",
        "      limits:          # the most it may use",
        '        cpu: "3"',
        "        memory: 4Gi",
        "$ kubectl apply -f video-encoder.yaml",
      ],
    ),
    saved("default/video-encoder"),
    filter(
      "Filter: who has 3 CPU free?",
      "NodeResourcesFit: free = allocatable − requests of pods already there. Real usage is NOT looked at.",
      [
        "node01 ✓ 4 free ≥ 3",
        "node02 ✗ Insufficient cpu (2)",
        "node03 ✗ Insufficient cpu (2)",
        "controlplane ✗ taint",
      ],
    ),
    bound([encoder.id], ["Binding video-encoder → node01"]),
    {
      ...runs("w1", [encoder.id], { [fresh("w1")]: ["cpu: requested 0 → 3", "free now: 1"] }),
      zoom: ["w1-kubelet", encoder.id, fresh("w1")],
      nodes: ["w1-kubelet", "w1-runtime", encoder.id, fresh("w1")],
    },
    {
      title: "A second encoder doesn't fit",
      text: "Even if the first encoder sits idle, its 3 CPU are reserved. The new one stays Pending: 'Insufficient cpu'.",
      nodes: ["stage-filter"],
      zoom: ["stage-filter"],
      edges: [E.qf],
      callouts: {
        "stage-filter": [
          "encoder-2 needs cpu 3",
          "node01 ✗ 1 free · node02/03 ✗ 2",
          "→ Pending (FailedScheduling)",
        ],
      },
    },
    {
      title: "elephant: a small memory limit",
      text: "A stress app with limits.memory 20Mi that really uses ~150Mi. It's scheduled on node03 and starts.",
      nodes: ["w3-kubelet", elephant.id],
      zoom: ["w3-kubelet", elephant.id],
      edges: [E.kubelet("w3")],
      reverse: [E.kubelet("w3")],
      creates: [elephant.id],
      status: { [elephant.id]: "Running" },
      callouts: {
        [elephant.id]: [
          "spec:",
          "  containers:",
          "  - name: mem-stress",
          "    image: polinux/stress",
          "    resources:",
          "      limits:",
          "        memory: 20Mi",
          "    command: [stress]",
          '    args: ["--vm", "1", "--vm-bytes", "150M"]',
        ],
      },
    },
    {
      title: "Over the memory limit → OOMKilled",
      text: "Memory over the limit = the container is KILLED (OOMKilled) and restarted again and again (CrashLoopBackOff). CPU over the limit is only slowed down (throttled).",
      nodes: [elephant.id],
      zoom: [elephant.id],
      edges: [],
      status: { [elephant.id]: "OOMKilled" },
      callouts: {
        [elephant.id]: [
          "150Mi > 20Mi → OOMKilled",
          "$ kubectl describe pod elephant",
          "    Last State:  Terminated",
          "      Reason:    OOMKilled",
        ],
      },
    },
    {
      title: "Fix: raise the limit, recreate",
      text: "Resources of a running pod can't be edited. Export it, change it, then replace --force (delete + create).",
      nodes: [elephant.id],
      zoom: [elephant.id],
      edges: [],
      status: { [elephant.id]: "Running" },
      callouts: {
        [elephant.id]: [
          "$ kubectl get pod elephant -o yaml > e.yaml",
          "# e.yaml: raise the limit",
          "    resources:",
          "      limits:",
          "        memory: 200Mi   # was 20Mi",
          "$ kubectl replace --force -f e.yaml",
          "→ Running ✓",
        ],
      },
    },
  ],
);

/* ======================= 7. ResourceQuota (+ LimitRange) ======================= */

const { app1, app2, quota, limitRange } = QUOTA;
const RESOURCE_QUOTA = story(
  "Resource quota",
  "kubectl apply -f dev-quota.yaml   # kind: ResourceQuota in namespace dev",
  "quota",
  [
    {
      title: "Give team dev a budget",
      text: "Real world: many teams share one cluster. Team dev gets a budget, like a family phone plan. (A ResourceQuota is a namespace object — drawn in dev's box.)",
      nodes: ["kubectl", "apiserver", quota.id],
      zoom: [quota.id],
      edges: [E.send],
      creates: [quota.id],
      callouts: {
        [quota.id]: [
          "$ kubectl create namespace dev",
          "# dev-quota.yaml",
          "apiVersion: v1",
          "kind: ResourceQuota",
          "metadata:",
          "  name: dev-quota",
          "  namespace: dev",
          "spec:",
          "  hard:",
          '    pods: "2"',
          '    requests.cpu: "1"',
          "    requests.memory: 1Gi",
          '    limits.cpu: "2"',
          "$ kubectl apply -f dev-quota.yaml",
          "→ Used: nothing yet",
        ],
      },
    },
    {
      title: "A pod with no requests is rejected",
      text: "Once a quota limits CPU/memory, every new pod MUST say how much it needs. app-1 sets nothing → rejected by the ResourceQuota admission plugin.",
      nodes: ["kubectl", "apiserver", "admission"],
      edges: [E.send, E.adm],
      callouts: {
        kubectl: [
          "$ kubectl run app-1 -n dev --image=nginx",
          "Error from server (Forbidden):",
          "  failed quota: dev-quota: must specify",
          "  limits.cpu, requests.cpu, requests.memory",
        ],
        admission: ["ResourceQuota ✗ no requests set"],
      },
    },
    {
      title: "A LimitRange gives defaults",
      text: "A LimitRange sets defaults (and min/max) for EACH container in dev.",
      nodes: ["kubectl", "apiserver", limitRange.id],
      zoom: [limitRange.id, quota.id],
      edges: [E.send],
      creates: [limitRange.id],
      callouts: {
        [limitRange.id]: [
          "# defaults.yaml",
          "apiVersion: v1",
          "kind: LimitRange",
          "metadata:",
          "  name: defaults",
          "spec:",
          "  limits:",
          "  - type: Container",
          "    defaultRequest:   # → requests",
          "      cpu: 500m",
          "      memory: 256Mi",
          "    default:          # → limits",
          '      cpu: "1"',
          "      memory: 512Mi",
          "$ kubectl apply -f defaults.yaml -n dev",
        ],
      },
    },
    {
      title: "Try again: mutate, then validate",
      text: "Mutating plugins run first: LimitRanger fills in the defaults. Then the validating ResourceQuota plugin checks the totals.",
      nodes: ["kubectl", "apiserver", "admission"],
      edges: [E.send, E.adm],
      callouts: {
        admission: [
          "1. LimitRanger adds:",
          "    resources:",
          "      requests: {cpu: 500m, memory: 256Mi}",
          '      limits:   {cpu: "1", memory: 512Mi}',
          "2. ResourceQuota: fits the budget ✓",
        ],
      },
    },
    {
      title: "app-1 runs",
      text: "app-1 is saved, scheduled (node01) and started. The quota now counts it.",
      nodes: [app1.id, quota.id, limitRange.id],
      zoom: [app1.id, quota.id, limitRange.id],
      edges: [`${quota.id}->${app1.id}`, `${limitRange.id}->${app1.id}`],
      creates: [app1.id],
      status: { [app1.id]: "Running" },
      callouts: { [quota.id]: ["Used: pods 1/2", "requests.cpu 500m/1"] },
    },
    {
      title: "app-2 fits too",
      text: "Same path. Now the budget is used up.",
      nodes: [app2.id, quota.id],
      zoom: [app2.id, quota.id],
      edges: [],
      creates: [app2.id],
      status: { [app2.id]: "Running" },
      callouts: { [quota.id]: ["Used: pods 2/2 · cpu 1/1", "the budget is full"] },
    },
    {
      title: "app-3 is rejected",
      text: "Rejected at the API server — it never reaches the scheduler. For a Deployment's pods, look in the ReplicaSet's events (kubectl describe rs).",
      nodes: ["kubectl", "apiserver", "admission"],
      edges: [E.send, E.adm],
      callouts: {
        kubectl: [
          "$ kubectl run app-3 -n dev --image=nginx",
          "Error from server (Forbidden):",
          "  exceeded quota: dev-quota,",
          "  requested: pods=1, used: pods=2,",
          "  limited: pods=2",
        ],
        admission: ["ResourceQuota ✗ over the budget"],
      },
    },
  ],
);

/* ======================= 8. DaemonSet ======================= */

const FIRST3 = ["w1", "w2", "w3"] as W[];
const TOLERATE_ALL = [
  "$ kubectl edit ds node-exporter -n monitoring",
  "spec:",
  "  template:",
  "    spec:",
  "      tolerations:",
  "      - operator: Exists   # no key = every taint",
];
const DAEMONSET = story("DaemonSet", "kubectl apply -f node-exporter.yaml   # kind: DaemonSet", "daemonset", [
  sends(
    "kubectl sends the DaemonSet",
    "Real world: a monitoring agent (node-exporter) must run on EVERY node. A DaemonSet = one copy per node. It has no replicas field.",
    [
      "# node-exporter.yaml",
      "apiVersion: apps/v1",
      "kind: DaemonSet           # no replicas:",
      "metadata:",
      "  name: node-exporter",
      "  namespace: monitoring",
      "spec:",
      "  selector:",
      "    matchLabels:",
      "      app: node-exporter",
      "  template:",
      "    metadata:",
      "      labels:",
      "        app: node-exporter",
      "    spec:                 # no tolerations",
      "      containers:",
      "      - name: node-exporter",
      "        image: prom/node-exporter",
      "$ kubectl apply -f node-exporter.yaml",
    ],
    { nodes: ["kubectl", "apiserver", "etcd"], edges: [E.send, E.save] },
  ),
  {
    title: "The DaemonSet controller counts nodes",
    text: "The DaemonSet controller (in controller-manager) checks every node. A taint the DaemonSet doesn't tolerate rules that node out.",
    nodes: ["controller", "apiserver"],
    edges: [E.ctrl],
    reverse: [E.ctrl],
    callouts: {
      controller: [
        "event: ADDED DaemonSet node-exporter",
        "controlplane ✗ taint",
        "node01 ✓ node02 ✓ node03 ✓ → 3 pods",
      ],
    },
  },
  {
    title: "One pod per node, pinned by affinity",
    text: "Each pod gets node affinity for exactly ONE node name, so the scheduler can only put it there.",
    nodes: ["controller", "apiserver", "etcd"],
    edges: [E.ctrl, E.save],
    callouts: { controller: ["POST 3 pods, each with", "affinity for one node"] },
  },
  {
    title: "The scheduler binds them",
    text: "DaemonSet pods go through the normal scheduler. The NodeAffinity filter leaves one node for each.",
    nodes: [...SCHED, "apiserver"],
    zoom: SCHED,
    edges: [E.watch, E.qf, E.fs, E.sb, E.bind],
    creates: FIRST3.map(exporterDs),
    status: each(
      FIRST3.map((w) => EXPORTER[w].id),
      "Pending",
    ),
    callouts: {
      "stage-filter": ["NodeAffinity: only its own node passes"],
      "stage-bind": ["h4n6t → node01", "m3q8r → node02", "c8j2d → node03"],
    },
  },
  {
    title: "kubelets start them",
    text: "One node-exporter per worker. A new node joins → it gets a pod automatically; a node leaves → its pod is cleaned up.",
    nodes: [...FIRST3.map((w) => `${w}-kubelet`), ...FIRST3.map((w) => EXPORTER[w].id)],
    zoom: [exporterDs("w1"), exporterDs("w2")],
    edges: FIRST3.map(E.kubelet),
    reverse: FIRST3.map(E.kubelet),
    status: each(
      FIRST3.map((w) => EXPORTER[w].id),
      "Running",
    ),
    callouts: { [EXPORTER.w1.id]: ["Running on node01"], [EXPORTER.w2.id]: ["Running on node02"] },
  },
  {
    title: "Why not the controlplane? Its taint.",
    text: "DaemonSets respect taints. The controlplane's taint keeps node-exporter out.",
    nodes: [fresh("cp")],
    zoom: [fresh("cp")],
    edges: [],
    callouts: {
      [fresh("cp")]: [
        "spec:",
        "  taints:",
        "  - key: node-role.kubernetes.io/control-plane",
        "    effect: NoSchedule",
        "→ node-exporter skipped",
      ],
    },
  },
  sends(
    "Tolerate every taint",
    "operator: Exists with no key tolerates EVERY taint. That's how kube-proxy runs on all nodes.",
    TOLERATE_ALL,
    {
      nodes: ["kubectl", "apiserver", "controller"],
      edges: [E.send, E.ctrl],
      callouts: {
        kubectl: TOLERATE_ALL,
        controller: ["controlplane ✓ now → 1 more pod"],
      },
    },
  ),
  {
    title: "Now on all 4 nodes",
    text: "The scheduler binds it and the controlplane's kubelet starts it: 4/4. (The other 3 pods are replaced too, because the template changed.)",
    nodes: [EXPORTER.cp.id],
    zoom: [exporterDs("cp")],
    edges: [E.bind],
    creates: [exporterDs("cp")],
    status: { [EXPORTER.cp.id]: "Running" },
    callouts: { [EXPORTER.cp.id]: ["Running on controlplane"] },
  },
]);

/* ======================= 9. Static pod ======================= */

const FOLDER = STATIC_FOLDER.id;
const STATIC_POD = story(
  "Static pod",
  "ssh node01 · kubectl run static-web --image=nginx --dry-run=client -o yaml > /etc/kubernetes/manifests/static-web.yaml",
  "static",
  [
    {
      title: "Put a pod file in the folder",
      text: "Real world: this is how the control plane itself (API server, etcd…) runs. On node01, write a plain Pod YAML into the kubelet's folder. Not kubectl apply — that makes a normal pod.",
      nodes: [FOLDER],
      zoom: [FOLDER, "w1-kubelet"],
      edges: [],
      callouts: {
        [FOLDER]: [
          "$ ssh node01",
          "$ kubectl run static-web --image=nginx \\",
          "    --dry-run=client -o yaml \\",
          "    > /etc/kubernetes/manifests/static-web.yaml",
          "# static-web.yaml",
          "apiVersion: v1",
          "kind: Pod",
          "metadata:",
          "  name: static-web",
          "spec:",
          "  containers:",
          "  - name: static-web",
          "    image: nginx",
        ],
      },
    },
    {
      title: "The kubelet sees the file",
      text: "The kubelet checks the folder every ~20 seconds. Which folder: staticPodPath in /var/lib/kubelet/config.yaml.",
      nodes: [FOLDER, "w1-kubelet"],
      edges: [`${FOLDER}->w1-kubelet`],
      callouts: {
        "w1-kubelet": [
          "# /var/lib/kubelet/config.yaml",
          "staticPodPath: /etc/kubernetes/manifests",
          "→ new file → run it",
        ],
      },
    },
    {
      title: "It starts it — no scheduler",
      text: "The kubelet runs it through containerd by itself. The API server and the scheduler are never asked.",
      nodes: ["w1-kubelet", "w1-runtime", STATIC_WEB.id],
      edges: [E.cri("w1"), `w1-kubelet->${STATIC_WEB.id}`],
      creates: [STATIC_WEB.id],
      status: { [STATIC_WEB.id]: "Running" },
      callouts: { "w1-runtime": ["start nginx"] },
    },
    {
      title: "A mirror pod appears in kubectl",
      text: "The kubelet tells the API server about it so kubectl can SEE it — named with the node at the end. It is read-only.",
      nodes: ["w1-kubelet", "apiserver", STATIC_WEB.id],
      zoom: ["w1-kubelet", STATIC_WEB.id],
      edges: [E.kubelet("w1")],
      status: { [STATIC_WEB.id]: "Mirror" },
      callouts: {
        "w1-kubelet": ["POST mirror pod static-web-node01"],
        [STATIC_WEB.id]: ["metadata:", "  ownerReferences:", "  - kind: Node", "    name: node01"],
      },
    },
    {
      title: "kubectl delete doesn't stick",
      text: "Deleting the mirror only removes the copy in the API server. The file is still there, so the kubelet makes it again.",
      nodes: ["kubectl", "apiserver"],
      edges: [E.send],
      callouts: { kubectl: ["$ kubectl delete pod static-web-node01", "→ a few seconds later it's back!"] },
    },
    {
      title: "Delete the FILE to remove it",
      text: "Remove the YAML from the folder: the kubelet stops the pod and deletes its mirror. Exam: find the node (get pods -o wide), ssh there, check staticPodPath, delete the file.",
      nodes: [FOLDER, "w1-kubelet", STATIC_WEB.id],
      edges: [`${FOLDER}->w1-kubelet`, `w1-kubelet->${STATIC_WEB.id}`],
      status: { [STATIC_WEB.id]: "Terminating" },
      callouts: {
        [FOLDER]: ["$ rm /etc/kubernetes/manifests/static-web.yaml"],
        "w1-kubelet": ["file gone → stop pod, delete mirror"],
      },
    },
  ],
  FOLDER,
);

/* ======================= 10. PriorityClasses + preemption ======================= */

const { batch, critical } = PRIORITY;
const PRIORITY_CLASSES = story(
  "Priority classes",
  "kubectl replace --force -f critical-app.yaml   # + priorityClassName: high-priority",
  "priority",
  [
    {
      title: "Make two PriorityClasses",
      text: "Real world: a payment app must win over batch jobs when the cluster is full. A PriorityClass is a name for a number: bigger = more important. No class → priority 0.",
      nodes: ["kubectl", "apiserver", "priorityclasses"],
      zoom: ["priorityclasses", "apiserver"],
      edges: [E.send],
      callouts: {
        priorityclasses: [
          "$ kubectl create priorityclass high-priority \\",
          "    --value=1000000",
          "$ kubectl create priorityclass low-priority \\",
          "    --value=1000",
        ],
      },
    },
    {
      title: "batch-job fills node03",
      text: "batch-job (low-priority) is scheduled like any pod. Only node03 has disktype=hdd. It takes 1.5 of node03's 2 CPU.",
      nodes: [batch.id, fresh("w3")],
      zoom: [batch.id, fresh("w3")],
      edges: [],
      creates: [batch.id],
      status: { [batch.id]: "Running" },
      callouts: {
        [batch.id]: ["spec:", "  priorityClassName: low-priority"],
        [fresh("w3")]: ["cpu requested 1.5 → 0.5 free"],
      },
    },
    {
      title: "critical-app is stuck Pending",
      text: "critical-app also needs 1.5 CPU on an hdd node. With priority 0 it can't push out batch-job (1000).",
      nodes: ["stage-queue", "stage-filter"],
      edges: [E.qf],
      callouts: {
        "stage-queue": ["critical-app · priority 0"],
        "stage-filter": [
          "node03 ✗ Insufficient cpu (0.5 free)",
          "node01/02 ✗ not hdd · cp ✗ taint",
          "0 < 1000 → can't preempt",
        ],
      },
    },
    {
      title: "Recreate it with high-priority",
      text: "priorityClassName can't be changed on a running pod. Export it, add the class, DELETE the old `priority: 0` line, then replace --force.",
      nodes: ["kubectl", "apiserver", "admission"],
      zoom: ["kubectl", "apiserver", "admission"],
      edges: [E.send, E.adm],
      callouts: {
        kubectl: [
          "$ kubectl get pod critical-app -o yaml > c.yaml",
          "# c.yaml: add one line, DELETE one line",
          "spec:",
          "  priorityClassName: high-priority   # add",
          "  priority: 0                        # delete, or rejected!",
          "$ kubectl replace --force -f c.yaml",
        ],
        admission: ["Priority: high-priority → 1000000"],
      },
    },
    {
      title: "Front of the queue",
      text: "PrioritySort puts the highest priority first.",
      nodes: ["priorityclasses", "stage-queue", "apiserver"],
      edges: [E.watch, E.prio],
      callouts: { "stage-queue": ["critical-app · 1000000 → first"] },
    },
    {
      title: "Filter fails → preemption",
      text: "Still no node fits. PostFilter (DefaultPreemption) asks: on which node would evicting LOWER-priority pods make room?",
      nodes: ["stage-filter"],
      zoom: ["stage-filter"],
      edges: [E.qf],
      callouts: {
        "stage-filter": [
          "no node fits → try preemption",
          "node03: batch-job 1000 < 1000000",
          "evict it → 2 free ≥ 1.5 ✓",
          "nominatedNodeName: node03",
        ],
      },
    },
    {
      title: "batch-job is evicted",
      text: "The victim gets a graceful shutdown. Like a full plane: the first-class passenger bumps the economy one.",
      nodes: [batch.id, "w3-kubelet", fresh("w3")],
      zoom: [batch.id, fresh("w3"), "w3-kubelet"],
      edges: [E.kubelet("w3")],
      reverse: [E.kubelet("w3")],
      status: { [batch.id]: "Evicted" },
      removes: [batch.id],
      callouts: { [batch.id]: ["preempted by critical-app"], [fresh("w3")]: ["cpu free: 0.5 → 2"] },
    },
    bound([critical.id], ["Binding critical-app → node03"]),
    runs("w3", [critical.id], { [critical.id]: ["Running · batch-job is gone"] }),
  ],
);

/* ======================= 11. A second scheduler ======================= */

const { scheduler, config } = SECOND;
const webCustom = SECOND.pod;
const ADDITIONAL_SCHEDULER = story(
  "Additional scheduler",
  "kubectl apply -f web-custom.yaml   # spec.schedulerName: my-scheduler",
  "second",
  [
    {
      title: "Store the scheduler's config",
      text: "Real world: a team needs its own placement rules (e.g. pack AI jobs together). Step 1: the second scheduler's config file, in a ConfigMap.",
      nodes: ["kubectl", "apiserver", config.id],
      zoom: [config.id],
      edges: [E.send],
      creates: [config.id],
      callouts: {
        [config.id]: [
          "# my-scheduler-config.yaml",
          "apiVersion: kubescheduler.config.k8s.io/v1",
          "kind: KubeSchedulerConfiguration",
          "profiles:",
          "- schedulerName: my-scheduler",
          "leaderElection:",
          "  leaderElect: false",
          "$ kubectl create configmap my-scheduler-config \\",
          "    -n kube-system \\",
          "    --from-file=my-scheduler-config.yaml",
        ],
      },
    },
    {
      title: "Run my-scheduler as a pod",
      text: "The same kube-scheduler program with its own --config. nodeName: controlplane puts it there with no scheduler. (It also needs a ServiceAccount + RBAC.)",
      nodes: [scheduler.id, config.id],
      zoom: [scheduler.id, config.id],
      edges: [`${config.id}->${scheduler.id}`],
      creates: [scheduler.id],
      status: { [scheduler.id]: "Running" },
      callouts: {
        [scheduler.id]: [
          "# my-scheduler.yaml (in kube-system)",
          "spec:",
          "  nodeName: controlplane",
          "  serviceAccountName: my-scheduler",
          "  containers:",
          "  - name: my-scheduler",
          "    image: registry.k8s.io/kube-scheduler:<version>",
          "    command:",
          "    - kube-scheduler",
          "    - --config=/etc/my-scheduler/my-scheduler-config.yaml",
          "    volumeMounts:",
          "    - name: config",
          "      mountPath: /etc/my-scheduler",
          "  volumes:",
          "  - name: config",
          "    configMap:",
          "      name: my-scheduler-config",
        ],
      },
    },
    sends(
      "A pod asks for my-scheduler",
      "Same as any pod, except spec.schedulerName says which scheduler should place it.",
      [
        "# web-custom.yaml",
        "apiVersion: v1",
        "kind: Pod",
        "metadata:",
        "  name: web-custom",
        "spec:",
        "  schedulerName: my-scheduler",
        "  containers:",
        "  - name: nginx",
        "    image: nginx",
        "$ kubectl apply -f web-custom.yaml",
      ],
      { nodes: ["kubectl", "apiserver", "etcd"], edges: [E.send, E.save] },
    ),
    {
      title: "The default scheduler ignores it",
      text: "kube-scheduler only takes pods whose schedulerName is default-scheduler (the default value).",
      nodes: ["apiserver", "stage-queue"],
      edges: [E.watch],
      callouts: { "stage-queue": ["schedulerName ≠ default-scheduler", "→ not mine, skip"] },
    },
    {
      title: "my-scheduler picks it up",
      text: "The name in the pod must match the PROFILE name in my-scheduler's config.",
      nodes: [scheduler.id, config.id, "apiserver"],
      zoom: [scheduler.id, config.id],
      edges: [`${scheduler.id}->apiserver`, `${config.id}->${scheduler.id}`],
      reverse: [`${scheduler.id}->apiserver`],
      callouts: { [scheduler.id]: ["event: web-custom is for me", "Filter → Score → node01"] },
    },
    {
      title: "my-scheduler binds it",
      text: "It sends the Binding, just like the default scheduler would.",
      nodes: [scheduler.id, "apiserver", webCustom.id],
      zoom: [scheduler.id],
      edges: [`${scheduler.id}->apiserver`],
      creates: [webCustom.id],
      status: { [webCustom.id]: "Pending" },
      callouts: { [scheduler.id]: ["POST Binding web-custom → node01"] },
    },
    {
      ...runs("w1", [webCustom.id], {
        [webCustom.id]: [
          "$ kubectl get events -o wide",
          "  REASON     SOURCE        MESSAGE",
          "  Scheduled  my-scheduler  … web-custom to node01",
        ],
      }),
      text: "node01's kubelet starts it. kubectl get events -o wide shows which scheduler placed it. A wrong schedulerName = Pending with NO error.",
    },
  ],
);

/* ======================= 12. Admission controllers (built-in) ======================= */

const ADMISSION_CONTROLLERS = story(
  "Admission controllers",
  "kubectl run nginx --image=nginx -n blue",
  "admission",
  [
    {
      title: "Three gates before etcd",
      text: "Every create/update goes through these, in order. Admission controllers are plugins built into the API server.",
      nodes: ["kubectl", "apiserver", "admission"],
      edges: [E.send, E.adm],
      callouts: {
        apiserver: ["1 authN: who are you?", "2 authZ: are you allowed?", "3 admission: is the request OK?"],
        admission: ["mutating plugins: may CHANGE it", "validating plugins: yes / no"],
      },
    },
    {
      title: "Which plugins are on?",
      text: "Look at the API server's static pod manifest (or kube-apiserver -h | grep enable-admission-plugins). Many are on by default.",
      nodes: ["cp-manifests", "admission"],
      zoom: ["cp-manifests", "admission"],
      edges: [],
      callouts: {
        "cp-manifests": [
          "# /etc/kubernetes/manifests/kube-apiserver.yaml",
          "spec:",
          "  containers:",
          "  - command:",
          "    - kube-apiserver",
          "    - --enable-admission-plugins=NodeRestriction",
        ],
        admission: ["also on by default: NamespaceLifecycle,", "LimitRanger, ResourceQuota, Priority…"],
      },
    },
    {
      title: "Namespace blue doesn't exist",
      text: "Real world: a developer deploys into a namespace nobody made yet. NamespaceLifecycle rejects it.",
      nodes: ["kubectl", "apiserver", "admission"],
      edges: [E.send, E.adm],
      callouts: {
        kubectl: [
          "$ kubectl run nginx --image=nginx -n blue",
          "Error from server (NotFound):",
          '  namespaces "blue" not found',
        ],
        admission: ["NamespaceLifecycle ✗ no namespace blue"],
      },
    },
    {
      title: "Turn on NamespaceAutoProvision",
      text: "Edit the API server's manifest. The kubelet sees the change and restarts kube-apiserver (it's a static pod).",
      nodes: ["cp-manifests", fresh("cp")],
      zoom: ["cp-manifests", fresh("cp")],
      edges: [`cp-manifests->${fresh("cp")}`],
      callouts: {
        "cp-manifests": [
          "$ vi /etc/kubernetes/manifests/kube-apiserver.yaml",
          "  - command:",
          "    - kube-apiserver",
          "    - --enable-admission-plugins=NodeRestriction,NamespaceAutoProvision",
        ],
        [fresh("cp")]: ["kubelet restarts kube-apiserver"],
      },
    },
    {
      title: "Try again",
      text: "NamespaceAutoProvision (a mutating plugin) creates namespace blue on the fly. The pod passes and is saved.",
      nodes: ["kubectl", "apiserver", "admission", "etcd"],
      edges: [E.send, E.adm, E.save],
      callouts: {
        admission: ["NamespaceAutoProvision:", "  creates namespace blue", "validating plugins ✓"],
      },
    },
    {
      ...lands(
        "w1",
        ADMISSION_POD.id,
        "nginx runs in blue",
        "Then it's scheduled and started as usual. Turn a plugin off with --disable-admission-plugins=…",
        ["namespace blue · Running on node01"],
      ),
    },
  ],
);

/* ======================= 13. Admission webhooks, end to end ======================= */

const { server, web } = WEBHOOK;
const whSvc = WEBHOOK.svc.id;
const CALL = [`admission->${whSvc}`, `${whSvc}->${server.id}`];
const ADMISSION_WEBHOOKS = story(
  "Mutating & validating webhooks",
  "kubectl run web --image=registry.internal/nginx",
  "webhook",
  [
    {
      title: "Deploy the webhook server",
      text: "Real world: the security team wants (1) a team label on every pod and (2) images only from registry.internal. You write one HTTPS app that answers both: the webhook server.",
      nodes: [server.id, whSvc],
      zoom: [server.id, whSvc],
      edges: [`${whSvc}->${server.id}`],
      creates: [server.id, whSvc],
      status: { [server.id]: "Running" },
      callouts: {
        [server.id]: ["$ kubectl apply -f pod-policy.yaml", "# a Deployment + a Service in webhook-system"],
      },
    },
    {
      title: "Give it a TLS certificate",
      text: "The API server only talks HTTPS to webhooks. The cert goes in a Secret mounted into the pod.",
      nodes: [server.id],
      zoom: [server.id, whSvc],
      edges: [],
      callouts: {
        [server.id]: [
          "$ kubectl create secret tls webhook-server-tls \\",
          "    --cert=tls.crt --key=tls.key \\",
          "    -n webhook-system",
          "→ listens on :8443 with that cert",
        ],
      },
    },
    {
      title: "Register both webhooks",
      text: "Two config objects tell the API server WHEN to call (rules) and WHERE (the Service + path). caBundle lets it trust the cert. No restart needed.",
      nodes: ["kubectl", "apiserver", "admission"],
      edges: [E.send, E.adm],
      callouts: {
        kubectl: [
          "# webhooks.yaml",
          "apiVersion: admissionregistration.k8s.io/v1",
          "kind: MutatingWebhookConfiguration",
          "metadata:",
          "  name: pod-policy",
          "webhooks:",
          "- name: mutate.pod-policy.io",
          "  clientConfig:",
          "    service:",
          "      namespace: webhook-system",
          "      name: pod-policy",
          "      path: /mutate",
          "    caBundle: LS0tLS1CRUdJTi…   # base64 CA",
          "  rules:",
          "  - operations: [CREATE]",
          '    apiGroups: [""]',
          "    apiVersions: [v1]",
          "    resources: [pods]",
          "  admissionReviewVersions: [v1]",
          "  sideEffects: None",
          "# + a ValidatingWebhookConfiguration: same, path /validate",
          "$ kubectl apply -f webhooks.yaml",
        ],
        admission: ["→ call /mutate, then /validate", "  on every pod CREATE"],
      },
    },
    sends(
      "A developer runs a pod",
      "The image comes from Docker Hub. Login and permission checks pass first.",
      ["$ kubectl run web --image=nginx"],
      {
        callouts: {
          kubectl: ["$ kubectl run web --image=nginx"],
          apiserver: ["authN ✓ authZ ✓ → admission"],
        },
      },
    ),
    {
      title: "Mutating phase: call /mutate",
      text: "Built-in mutating plugins run, then MutatingAdmissionWebhook POSTs an AdmissionReview to your Service. The answer can carry a JSON patch.",
      nodes: ["admission", whSvc, server.id],
      zoom: [whSvc, server.id],
      edges: CALL,
      callouts: {
        [server.id]: [
          "POST /mutate  (an AdmissionReview)",
          "# the answer:",
          "response:",
          "  uid: <same uid as the request>",
          "  allowed: true",
          "  patchType: JSONPatch",
          "  patch: <base64 of>",
          '    [{"op": "add",',
          '      "path": "/metadata/labels/team",',
          '      "value": "web"}]',
        ],
      },
    },
    {
      title: "The patch is applied",
      text: "The API server changes the pod. Then it checks the pod's schema (is the YAML valid?).",
      nodes: ["apiserver", "admission"],
      zoom: ["apiserver", "admission"],
      edges: [E.adm],
      callouts: {
        admission: [
          "# the pod after the patch",
          "metadata:",
          "  labels:",
          "    run: web",
          "    team: web      # added by /mutate",
          "→ then: schema validation ✓",
        ],
      },
    },
    {
      title: "Validating phase: call /validate",
      text: "Validating webhooks run AFTER all mutation, so they see the final pod. They can only say yes or no.",
      nodes: ["admission", whSvc, server.id],
      zoom: [whSvc, server.id],
      edges: CALL,
      callouts: {
        [server.id]: [
          "POST /validate",
          "# image: nginx → docker.io ✗",
          "response:",
          "  allowed: false",
          "  status:",
          "    message: images must come from registry.internal",
        ],
      },
    },
    {
      title: "Rejected",
      text: "One 'no' is enough. Nothing is saved in etcd.",
      nodes: ["kubectl", "apiserver"],
      edges: [E.send],
      reverse: [E.send],
      callouts: {
        kubectl: [
          "Error from server: admission webhook",
          '  "validate.pod-policy.io" denied the request:',
          "  images must come from registry.internal",
        ],
      },
    },
    {
      title: "Try again with the right image",
      text: "kubectl run web --image=registry.internal/nginx. /mutate adds the label, /validate says yes.",
      nodes: ["kubectl", "apiserver", "admission", whSvc, server.id],
      zoom: [whSvc, server.id],
      edges: [E.send, E.adm, ...CALL],
      callouts: {
        [server.id]: [
          "$ kubectl run web --image=registry.internal/nginx",
          "/mutate   → + label team=web",
          "/validate → registry.internal ✓",
          "→ allowed: true",
        ],
      },
    },
    {
      ...lands(
        "w1",
        web.id,
        "Saved, scheduled, running",
        "Saved in etcd with the new label, then scheduled and started as usual.",
        ["labels: team=web ← /mutate", "Running on node01"],
      ),
    },
    {
      title: "Exam trap: failurePolicy",
      text: "If the webhook is down: failurePolicy: Fail rejects EVERY matching request; Ignore lets them through. Mutating webhooks always run before validating ones.",
      nodes: [server.id],
      zoom: [server.id, whSvc],
      edges: [],
      callouts: {
        [server.id]: [
          "webhooks:",
          "- name: validate.pod-policy.io",
          "  failurePolicy: Fail   # webhook down → EVERY pod rejected",
          "  # failurePolicy: Ignore → let them through",
        ],
      },
    },
  ],
);

export const SCHEDULING_WALKTHROUGHS = [
  NODE_BINDING,
  LABELS_AND_SELECTORS,
  TAINTS,
  NODE_SELECTOR,
  NODE_AFFINITY,
  RESOURCE_REQUESTS,
  RESOURCE_QUOTA,
  DAEMONSET,
  STATIC_POD,
  PRIORITY_CLASSES,
  ADDITIONAL_SCHEDULER,
  ADMISSION_CONTROLLERS,
  ADMISSION_WEBHOOKS,
];
