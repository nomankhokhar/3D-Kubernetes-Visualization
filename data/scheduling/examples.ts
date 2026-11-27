import type { ComponentData, ContainerSpec, Fact } from "@/lib/types";
import type { NsSpec, PodSpec } from "./cluster";
import { daemonSet, nodeInfo, nsZone, schedPod } from "./parts";

/*
 * The animations' OWN example objects — the normal diagram is never used by an animation.
 * Every animation starts on an empty cluster and creates its examples step by step.
 *
 * Ids start with "ex-". They are hidden in the normal diagram (Walkthrough `only`) and are drawn
 * in the Pods areas, whose normal content is hidden while an animation plays.
 *
 * The animations' clean cluster: node01 + node02 disktype=ssd, node03 disktype=hdd, nothing
 * requested, and no taints except the controlplane's (a story adds any others it needs).
 */

export type Area = "cp" | "w1" | "w2" | "w3";
export type ExampleBox = { area: Area; ns: NsSpec };
type Card = { id: string; data: ComponentData };

const NODE: Record<Area, string> = { cp: "controlplane", w1: "node01", w2: "node02", w3: "node03" };
const SUBNET: Record<Area, string> = { cp: "10.244.0", w1: "10.244.1", w2: "10.244.2", w3: "10.244.3" };

type PodInput = {
  area: Area;
  name: string;
  ip: number; // last part of the pod IP
  image: string;
  container?: string;
  port?: number;
  facts: Fact[];
  labels?: string[];
  subtitle?: string;
  summary: string;
  points?: string[];
};

/** An example pod. */
function pod(id: string, p: PodInput): PodSpec {
  const containers: ContainerSpec[] = [
    { name: p.container ?? p.image.split(/[/:]/).slice(-2, -1)[0] ?? p.image, image: p.image, port: p.port },
  ];
  return {
    id,
    data: schedPod({
      name: p.name,
      ip: `${SUBNET[p.area]}.${p.ip}`,
      node: NODE[p.area],
      containers,
      facts: p.facts,
      labels: p.labels,
      subtitle: p.subtitle,
      summary: p.summary,
      points: p.points,
    }),
  };
}

const box = (area: Area, id: string, ns: string, items: PodSpec[], side?: NsSpec["side"]): ExampleBox => ({
  area,
  ns: {
    id,
    data: nsZone(ns, "Made by this animation."),
    items: items.map((p) => ({ type: "pod" as const, pod: p })),
    side,
  },
});

/* ======================= Fresh node cards (nothing requested yet) ======================= */

export const FRESH_NODES: Record<Area, ComponentData> = {
  cp: nodeInfo("controlplane", [
    { key: "label", value: "node-role…/control-plane" },
    { key: "taint", value: "control-plane:NoSchedule" },
    { key: "cpu", value: "2 · requested 0.65" },
  ]),
  w1: nodeInfo("node01", [
    { key: "labels", value: "disktype=ssd" },
    { key: "", value: "kubernetes.io/os=linux" },
    { key: "taints", value: "none" },
    { key: "cpu", value: "4 · requested 0" },
    { key: "memory", value: "8Gi · requested 0" },
  ]),
  w2: nodeInfo("node02", [
    { key: "labels", value: "disktype=ssd" },
    { key: "taints", value: "none" },
    { key: "cpu", value: "2 · requested 0" },
    { key: "memory", value: "4Gi · requested 0" },
  ]),
  w3: nodeInfo("node03", [
    { key: "labels", value: "disktype=hdd" },
    { key: "taints", value: "none" },
    { key: "cpu", value: "2 · requested 0" },
    { key: "memory", value: "4Gi · requested 0" },
  ]),
};
export const fresh = (area: Area) => `ex-${area}-info`;

const folder = (file: string): ComponentData => ({
  kind: "file",
  title: "/etc/kubernetes/manifests",
  subtitle: "staticPodPath on node01",
  facts: [{ key: "", value: file }],
  summary:
    "Drop a pod YAML in this folder and the kubelet runs it — no API server, no scheduler. Delete the file and the pod is gone.",
  commands: ["cat /var/lib/kubelet/config.yaml | grep staticPodPath"],
});
/** node01's static pod folder: empty, or with the Static pod animation's file. */
export const EMPTY_FOLDER: Card = { id: "ex-w1-folder", data: folder("(empty)") };
export const STATIC_FOLDER: Card = { id: "ex-w1-static-folder", data: folder("static-web.yaml") };

/**
 * Every animation swaps these diagram cards for fresh ones. pod-critical is in both lists so it
 * stays hidden everywhere, as before (it's in the diagram's layout but no animation uses it now).
 */
export const FRESH = {
  hides: ["cp-info", "w1-info", "w2-info", "w3-info", "w1-static-path", "pod-critical"],
  only: [...(["cp", "w1", "w2", "w3"] as Area[]).map(fresh), "pod-critical"],
};

/* ======================= 1. Manual scheduling (nodeName / Binding) ======================= */

export const BIND = {
  web: pod("ex-bind-web", {
    area: "w3",
    name: "web",
    ip: 30,
    image: "nginx",
    port: 80,
    facts: [{ key: "nodeName", value: "node03 (set by you)" }],
    summary: "Made with spec.nodeName: node03 — no scheduler was asked.",
  }),
  api: pod("ex-bind-api", {
    area: "w1",
    name: "api",
    ip: 30,
    image: "nginx",
    port: 80,
    facts: [{ key: "bound by", value: "a Binding you POSTed" }],
    summary: "Was Pending (no scheduler). A Binding object set its nodeName to node01.",
  }),
};
const BIND_BOXES = [
  box("w3", "ex-bind-ns-3", "default", [BIND.web]),
  box("w1", "ex-bind-ns-1", "default", [BIND.api]),
];

/* ======================= 2. Labels & selectors ======================= */

const FRONTEND = {
  name: "frontend",
  replicas: 2,
  selector: "app=shop,tier=frontend",
  image: "nginx",
  hash: "7d4b9c",
};
const frontPod = (id: string, suffix: string, ip: number) =>
  pod(id, {
    area: "w1",
    name: `frontend-7d4b9c-${suffix}`,
    ip,
    image: "nginx",
    port: 80,
    labels: ["app=shop", "tier=frontend"],
    facts: [{ key: "labels from", value: "the pod template" }],
    summary: "Made by the frontend ReplicaSet. Its labels come from the Deployment's pod template.",
  });
export const LABELS = {
  backend: pod("ex-backend", {
    area: "w1",
    name: "backend",
    ip: 31,
    image: "shop/api",
    container: "api",
    port: 8080,
    labels: ["app=shop", "tier=backend"],
    facts: [{ key: "annotation", value: "contact: team@shop" }],
    summary:
      "Labels are for selecting. The annotation is a note for people and tools — you can't select on it.",
  }),
  frontA: frontPod("ex-front-a", "k2m8x", 32),
  frontB: frontPod("ex-front-b", "p9z4q", 33),
  svc: {
    id: "ex-frontend-svc",
    data: {
      kind: "service",
      title: "frontend",
      subtitle: "Service · ClusterIP",
      ip: "10.96.40.10",
      facts: [
        { key: "selector", value: "tier=frontend" },
        { key: "endpoints", value: "2 pods" },
      ],
      summary:
        "Finds its pods by label, like the ReplicaSet does. backend has tier=backend, so it isn't picked.",
    } satisfies ComponentData,
  },
};
const LABEL_BOXES: ExampleBox[] = [
  {
    area: "w1",
    ns: {
      id: "ex-shop-ns",
      data: nsZone("shop", "Made by this animation."),
      items: [
        { type: "pod", pod: LABELS.backend },
        { type: "deploy", w: FRONTEND, pods: [LABELS.frontA, LABELS.frontB] },
      ],
      side: [
        {
          ...LABELS.svc,
          to: LABELS.frontA.id,
          into: "right",
          line: {
            kind: "traffic",
            label: "tier=frontend",
            description: "The Service's selector matches these pods.",
          },
        },
      ],
    },
  },
];
export const SHOP_DEPLOY = "ex-shop-ns-deploy";

/* ======================= 3. Taints & tolerations ======================= */

export const TAINT = {
  mosquito: pod("ex-mosquito", {
    area: "w3",
    name: "mosquito",
    ip: 31,
    image: "nginx",
    port: 80,
    facts: [{ key: "tolerations", value: "none" }],
    summary: "No toleration: kept off node02. Later evicted from node03 by a NoExecute taint.",
  }),
  bee: pod("ex-bee", {
    area: "w2",
    name: "bee",
    ip: 30,
    image: "nginx",
    port: 80,
    facts: [
      { key: "tolerates", value: "spray=mortein" },
      { key: "effect", value: "NoSchedule" },
    ],
    summary: "Has the pass (a matching toleration), so node02 is allowed — not forced.",
  }),
};
const TAINT_BOXES = [
  box("w3", "ex-taint-ns-3", "default", [TAINT.mosquito]),
  box("w2", "ex-taint-ns-2", "default", [TAINT.bee]),
];

/* ======================= 4. nodeSelector ======================= */

export const SELECTOR_POD = pod("ex-data-proc", {
  area: "w1",
  name: "data-processor",
  ip: 34,
  image: "data-processor",
  container: "proc",
  facts: [{ key: "nodeSelector", value: "size=Large" }],
  summary: "A heavy job that must run on the big node: nodeSelector size=Large.",
});
const SELECTOR_BOXES = [box("w1", "ex-sel-ns", "default", [SELECTOR_POD])];

/* ======================= 5. Node affinity ======================= */

const BLUE = { name: "blue", replicas: 2, selector: "app=blue", image: "nginx", hash: "6c9f7b" };
const bluePod = (id: string, suffix: string, ip: number) =>
  pod(id, {
    area: "w1",
    name: `blue-6c9f7b-${suffix}`,
    ip,
    image: "nginx",
    port: 80,
    facts: [{ key: "required", value: "color In [blue]" }],
    summary: "Required node affinity (a MUST): only nodes with color=blue pass Filter.",
  });
export const AFFINITY = {
  blueA: bluePod("ex-blue-a", "k2m8x", 35),
  blueB: bluePod("ex-blue-b", "p9z4q", 36),
  cache: pod("ex-pref-cache", {
    area: "w3",
    name: "cache",
    ip: 32,
    image: "redis",
    port: 6379,
    facts: [{ key: "preferred", value: "disktype In [hdd] · 50" }],
    summary: "Preferred node affinity (a wish): adds 50 points in Score to hdd nodes.",
  }),
};
const AFFINITY_BOXES: ExampleBox[] = [
  {
    area: "w1",
    ns: {
      id: "ex-blue-ns",
      data: nsZone("default", "Made by this animation."),
      items: [{ type: "deploy", w: BLUE, pods: [AFFINITY.blueA, AFFINITY.blueB] }],
    },
  },
  box("w3", "ex-pref-ns", "default", [AFFINITY.cache]),
];
export const BLUE_DEPLOY = "ex-blue-ns-deploy";

/* ======================= 6. Resource requests & limits ======================= */

export const RESOURCES = {
  encoder: pod("ex-encoder", {
    area: "w1",
    name: "video-encoder",
    ip: 37,
    image: "ffmpeg",
    facts: [
      { key: "requests", value: "cpu 3 · memory 2Gi" },
      { key: "limits", value: "cpu 3 · memory 4Gi" },
    ],
    summary: "Needs 3 CPU. Only node01 (4 CPU) has room for that REQUEST.",
  }),
  elephant: pod("ex-elephant", {
    area: "w3",
    name: "elephant",
    ip: 33,
    image: "polinux/stress",
    container: "stress",
    facts: [
      { key: "limits", value: "memory 20Mi" },
      { key: "uses", value: "~150Mi" },
    ],
    summary: "Uses more memory than its limit → OOMKilled. Fix: raise limits.memory and recreate.",
  }),
};
const RESOURCE_BOXES = [
  box("w1", "ex-res-ns-1", "default", [RESOURCES.encoder]),
  box("w3", "ex-res-ns-3", "default", [RESOURCES.elephant]),
];

/* ======================= 7. ResourceQuota + LimitRange ======================= */

const appPod = (id: string, name: string, ip: number) =>
  pod(id, {
    area: "w1",
    name,
    ip,
    image: "nginx",
    port: 80,
    facts: [
      { key: "requests ← LR", value: "cpu 500m · 256Mi" },
      { key: "limits ← LR", value: "cpu 1 · 512Mi" },
    ],
    summary: "Set no resources. The LimitRange filled them in; the ResourceQuota counted them.",
  });
export const QUOTA = {
  app1: appPod("ex-app-1", "app-1", 38),
  app2: appPod("ex-app-2", "app-2", 39),
  quota: {
    id: "ex-quota",
    data: {
      kind: "policy",
      title: "ResourceQuota",
      subtitle: "dev · the team's budget",
      facts: [
        { key: "pods", value: "2" },
        { key: "requests.cpu", value: "1" },
        { key: "requests.memory", value: "1Gi" },
        { key: "limits.cpu", value: "2" },
      ],
      summary: "The most the dev namespace may use in total (like a family phone plan).",
      commands: ["kubectl describe resourcequota -n dev   # Used vs Hard"],
    } satisfies ComponentData,
  },
  limitRange: {
    id: "ex-limitrange",
    data: {
      kind: "policy",
      title: "LimitRange",
      subtitle: "dev · rules for EACH container",
      facts: [
        { key: "defaultRequest", value: "cpu 500m · 256Mi" },
        { key: "default (limit)", value: "cpu 1 · 512Mi" },
        { key: "max (limit)", value: "cpu 1" },
      ],
      summary: "Defaults for containers that set nothing: defaultRequest → the request, default → the limit.",
      commands: ["kubectl describe limitrange -n dev"],
    } satisfies ComponentData,
  },
};
const QUOTA_BOXES = [
  box(
    "w1",
    "ex-quota-ns",
    "dev",
    [QUOTA.app1, QUOTA.app2],
    [
      {
        ...QUOTA.quota,
        to: QUOTA.app1.id,
        into: { side: "right", at: 30 },
        line: {
          kind: "policy",
          label: "counted",
          description: "The ResourceQuota plugin counts every new pod.",
        },
      },
      {
        ...QUOTA.limitRange,
        to: QUOTA.app1.id,
        into: { side: "right", at: 75 },
        line: {
          kind: "policy",
          label: "defaults",
          description: "LimitRanger filled in the missing resources.",
        },
      },
    ],
  ),
];

/* ======================= 8. DaemonSet ======================= */

export const EXPORTER = Object.fromEntries(
  (["w1", "w3", "w2", "cp"] as Area[]).map((a, i) => [
    a,
    pod(`ex-exporter-${a}`, {
      area: a,
      name: `node-exporter-${["h4n6t", "c8j2d", "m3q8r", "z2w7k"][i]}`,
      ip: 40,
      image: "prom/node-exporter",
      container: "exporter",
      port: 9100,
      facts: [{ key: "pinned to", value: `${NODE[a]} (affinity)` }],
      summary: `node-exporter's copy on ${NODE[a]}: made by the DaemonSet controller, placed by the scheduler.`,
    }),
  ]),
) as Record<Area, PodSpec>;
export const exporterDs = (a: Area) => `ex-exporter-ds-${a}`;
const DAEMONSET_BOXES: ExampleBox[] = (["w1", "w3", "w2", "cp"] as Area[]).map((a) => ({
  area: a,
  ns: {
    id: `ex-exporter-ns-${a}`,
    data: nsZone("monitoring", "Made by this animation."),
    items: [
      {
        type: "ds",
        id: exporterDs(a),
        data: daemonSet("node-exporter", NODE[a], "One node-exporter pod on every node it may run on.", [
          "First with no tolerations (2 nodes), then with operator: Exists (all 4).",
        ]),
        pod: EXPORTER[a],
      },
    ],
  },
}));

/* ======================= 9. Static pod ======================= */

export const STATIC_WEB = pod("ex-static-web", {
  area: "w1",
  name: "static-web-node01",
  ip: 41,
  image: "nginx",
  port: 80,
  subtitle: "Static pod · mirror in kubectl",
  facts: [
    { key: "made by", value: "kubelet, from a file" },
    { key: "owner", value: "Node/node01" },
  ],
  summary: "node01's kubelet runs it from static-web.yaml. kubectl only sees a read-only MIRROR.",
});
const STATIC_BOXES = [box("w1", "ex-static-ns", "default", [STATIC_WEB])];

/* ======================= 10. PriorityClasses + preemption ======================= */

export const PRIORITY = {
  batch: pod("ex-batch", {
    area: "w3",
    name: "batch-job",
    ip: 34,
    image: "busybox",
    container: "worker",
    facts: [
      { key: "priorityClass", value: "low-priority (1000)" },
      { key: "nodeSelector", value: "disktype=hdd" },
      { key: "requests", value: "cpu 1500m" },
    ],
    summary: "A low-priority pod that fills node03. It gets evicted.",
  }),
  critical: pod("ex-critical", {
    area: "w3",
    name: "critical-app",
    ip: 35,
    image: "nginx",
    port: 80,
    facts: [
      { key: "priorityClass", value: "high-priority" },
      { key: "nodeSelector", value: "disktype=hdd" },
      { key: "requests", value: "cpu 1500m" },
    ],
    summary: "Was Pending with priority 0. Recreated with high-priority, it pushed batch-job out.",
  }),
};
const PRIORITY_BOXES = [box("w3", "ex-prio-ns", "default", [PRIORITY.batch, PRIORITY.critical])];

/* ======================= 11. A second scheduler ======================= */

export const SECOND = {
  scheduler: pod("ex-my-scheduler", {
    area: "cp",
    name: "my-scheduler",
    ip: 30,
    image: "registry.k8s.io/kube-scheduler",
    container: "kube-second-scheduler",
    port: 10259,
    facts: [
      { key: "config", value: "my-scheduler-config" },
      { key: "nodeName", value: "controlplane" },
    ],
    summary: "The same kube-scheduler program, started with --config from the ConfigMap.",
  }),
  config: {
    id: "ex-sched-config",
    data: {
      kind: "configmap",
      title: "my-scheduler-config",
      subtitle: "ConfigMap · kube-system",
      facts: [
        { key: "kind", value: "KubeSchedulerConfig." },
        { key: "schedulerName", value: "my-scheduler" },
        { key: "leaderElect", value: "false" },
      ],
      summary: "profiles[].schedulerName is the name pods must use.",
    } satisfies ComponentData,
  },
  pod: pod("ex-web-custom", {
    area: "w1",
    name: "web-custom",
    ip: 42,
    image: "nginx",
    port: 80,
    facts: [{ key: "schedulerName", value: "my-scheduler" }],
    summary: "Asks for my-scheduler, so the default scheduler ignores it.",
  }),
};
const SECOND_BOXES = [
  box(
    "cp",
    "ex-second-ns",
    "kube-system",
    [SECOND.scheduler],
    [
      {
        ...SECOND.config,
        to: SECOND.scheduler.id,
        into: { side: "right", at: 25 },
        line: { kind: "policy", label: "mounted", description: "Mounted as a file; --config=<that file>." },
      },
    ],
  ),
  box("w1", "ex-second-ns-1", "default", [SECOND.pod]),
];

/* ======================= 12. Admission controllers (built-in) ======================= */

export const ADMISSION_POD = pod("ex-adm-nginx", {
  area: "w1",
  name: "nginx",
  ip: 43,
  image: "nginx",
  port: 80,
  facts: [{ key: "namespace", value: "blue (auto-made)" }],
  summary: "Its namespace didn't exist. NamespaceAutoProvision created it on the fly.",
});
const ADMISSION_BOXES = [box("w1", "ex-adm-ns", "blue", [ADMISSION_POD])];

/* ======================= 13. Admission webhooks, end to end ======================= */

export const WEBHOOK = {
  server: pod("ex-wh-server", {
    area: "w3",
    name: "pod-policy-5d8f4c-x1w2e",
    ip: 36,
    image: "myregistry/pod-policy",
    container: "webhook",
    port: 8443,
    facts: [
      { key: "/mutate", value: "adds label team" },
      { key: "/validate", value: "only registry.internal" },
    ],
    summary: "Your webhook: an HTTPS app that answers AdmissionReview requests from the API server.",
  }),
  svc: {
    id: "ex-wh-svc",
    data: {
      kind: "service",
      title: "pod-policy",
      subtitle: "Service · ClusterIP",
      ip: "10.96.30.20",
      facts: [
        { key: "port", value: "443" },
        { key: "targetPort", value: "8443" },
      ],
      summary: "The address in the webhook configs: pod-policy.webhook-system.svc:443.",
    } satisfies ComponentData,
  },
  web: pod("ex-wh-web", {
    area: "w1",
    name: "web",
    ip: 44,
    image: "registry.internal/nginx",
    container: "nginx",
    port: 80,
    labels: ["run=web", "team=web"],
    facts: [{ key: "team label", value: "added by /mutate" }],
    summary: "Passed both webhooks: mutated (label added), then validated (allowed image).",
  }),
};
const WEBHOOK_BOXES = [
  box(
    "w3",
    "ex-wh-ns",
    "webhook-system",
    [WEBHOOK.server],
    [
      {
        ...WEBHOOK.svc,
        to: WEBHOOK.server.id,
        into: "right",
        line: {
          kind: "traffic",
          label: "→ :8443",
          description: "Forwards AdmissionReview calls to the webhook pod.",
        },
      },
    ],
  ),
  box("w1", "ex-wh-ns-1", "default", [WEBHOOK.web]),
];

/* ======================= all of them ======================= */

export const EXAMPLE_BOXES = {
  binding: BIND_BOXES,
  labels: LABEL_BOXES,
  taints: TAINT_BOXES,
  selector: SELECTOR_BOXES,
  affinity: AFFINITY_BOXES,
  resources: RESOURCE_BOXES,
  quota: QUOTA_BOXES,
  daemonset: DAEMONSET_BOXES,
  static: STATIC_BOXES,
  priority: PRIORITY_BOXES,
  second: SECOND_BOXES,
  admission: ADMISSION_BOXES,
  webhook: WEBHOOK_BOXES,
};
export type ExampleName = keyof typeof EXAMPLE_BOXES;

/** Every id inside some boxes (for a walkthrough's `only`). */
export function idsOf(boxes: ExampleBox[]): string[] {
  return boxes.flatMap(({ ns }) => [
    ns.id,
    ...ns.items.flatMap((i) =>
      i.type === "pod"
        ? [i.pod.id]
        : i.type === "ds"
          ? [i.id, i.pod.id]
          : [`${ns.id}-deploy`, `${ns.id}-rs`, ...i.pods.map((p) => p.id)],
    ),
    ...(ns.side ?? []).map((s) => s.id),
  ]);
}
