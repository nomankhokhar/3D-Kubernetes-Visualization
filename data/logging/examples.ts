import type { ComponentData, ZoneData } from "@/lib/types";
import type { WorkloadInput } from "../core-concepts/workload-parts";
import { LOKI, fluentBitPod, logFiles, logPod, metricsServerPod, nsZone } from "./parts";

/**
 * The animations' own example objects (ids start with "ex-"). Each animation builds its world
 * from these on an EMPTY cluster; the main diagram's pods are never used. They are drawn in the
 * same Pods areas, hidden unless their animation is playing.
 */

export type Area = "w1" | "w2";
type Card = { id: string; data: ComponentData };
export type Item =
  | ({ type: "pod" } & Card)
  | { type: "ds"; id: string; data: ZoneData; pod: Card }
  | { type: "deploy"; id: string; w: WorkloadInput; pod: Card };
export type NsSpec = { id: string; data: ZoneData; items: Item[]; cols?: number };
/** `same`: drawn in the previous box's spot (the same pod, recreated). */
export type ExampleBox = { area: Area; ns: NsSpec; same?: boolean };

const DEFAULT = nsZone("default", "Where pods go without -n.");

/* ---------- cards that replace the main diagram's while an animation plays ---------- */

/** Log-file cards with no app pods yet (the main diagram's ones list its pods' files). */
export const FRESH_LOGS: Record<Area, ComponentData> = {
  w1: logFiles("node01", [{ key: "", value: "(no app pods yet)" }]),
  w2: logFiles("node02", [{ key: "", value: "(no app pods yet)" }]),
};
export const LOKI_EX: Card = {
  id: "ex-loki",
  data: { ...LOKI, facts: [{ key: "keeps", value: "30 days" }] },
};

/* ---------- 1 · Metrics Server + kubectl top ---------- */

const MS_W: WorkloadInput = {
  name: "metrics-server",
  replicas: 1,
  selector: "k8s-app=metrics-server",
  image: "registry.k8s.io/metrics-server/metrics-server:v0.7",
  hash: "6d94bc8694",
};
const shopWeb: Card = {
  id: "ex-shop-web",
  data: logPod({
    name: "shop-web",
    ip: "10.244.1.10",
    node: "node01",
    containers: [{ name: "nginx", image: "nginx", port: 80 }],
    facts: [
      { key: "requests", value: "cpu 250m · 128Mi" },
      { key: "uses now", value: "cpu 820m · 210Mi" },
    ],
    summary: "The shop's web pod. It is busy: it uses far more CPU than it requested.",
    commands: ["kubectl top pod shop-web"],
  }),
};
const shopDb: Card = {
  id: "ex-shop-db",
  data: logPod({
    name: "shop-db",
    ip: "10.244.2.10",
    node: "node02",
    containers: [{ name: "mysql", image: "mysql:8", port: 3306 }],
    facts: [
      { key: "requests", value: "cpu 500m · 1Gi" },
      { key: "uses now", value: "cpu 120m · 610Mi" },
    ],
    summary: "The shop's database. Quiet right now.",
    commands: ["kubectl top pod shop-db"],
  }),
};

export const EX = {
  metricsServer: {
    id: "ex-metrics-server",
    data: metricsServerPod("metrics-server-6d94bc8694-p9z4q", "10.244.1.11"),
  },
  shopWeb,
  shopDb,
  webapp1: {
    id: "ex-webapp-1",
    data: logPod({
      name: "webapp-1",
      ip: "10.244.1.20",
      node: "node01",
      containers: [{ name: "simple-webapp", image: "event-simulator" }],
      facts: [{ key: "prints to", value: "stdout" }],
      summary: "A web app that prints every login to stdout.",
    }),
  },
  webapp2: {
    id: "ex-webapp-2",
    data: logPod({
      name: "webapp-2",
      ip: "10.244.2.20",
      node: "node02",
      containers: [
        { name: "simple-webapp", image: "event-simulator" },
        { name: "db", image: "mysql:8" },
      ],
      facts: [{ key: "log files", value: "one per container" }],
      summary: "A shop app with two containers: the web app and its database.",
    }),
  },
  api: {
    id: "ex-api",
    data: logPod({
      name: "api",
      ip: "10.244.2.30",
      node: "node02",
      containers: [{ name: "api", image: "shop/api:2.1" }],
      facts: [{ key: "DB_PASSWORD", value: "from env (wrong!)" }],
      summary: "The shop's API. Its database password is wrong, so it crashes right after it starts.",
    }),
  },
  legacyV1: {
    id: "ex-legacy-v1",
    data: logPod({
      name: "legacy-app",
      ip: "10.244.1.30",
      node: "node01",
      containers: [{ name: "app", image: "legacy/app" }],
      facts: [{ key: "writes to", value: "/var/log/app.log" }],
      summary: "An old app that writes its log to a FILE inside the container, not to stdout.",
    }),
  },
  legacyV2: {
    id: "ex-legacy-v2",
    data: logPod({
      name: "legacy-app",
      ip: "10.244.1.31",
      node: "node01",
      containers: [
        { name: "app", image: "legacy/app" },
        { name: "log-tailer", image: "busybox" },
      ],
      facts: [
        { key: "volume", value: "emptyDir · logs" },
        { key: "app writes", value: "/var/log/app.log" },
        { key: "log-tailer", value: "tail -F → stdout" },
      ],
      summary: "Recreated with a sidecar: log-tailer reads the shared file and prints it to its own stdout.",
    }),
  },
  checkout: {
    id: "ex-checkout",
    data: logPod({
      name: "checkout",
      ip: "10.244.2.40",
      node: "node02",
      containers: [{ name: "checkout", image: "shop/checkout" }],
      facts: [{ key: "prints", value: "payment failed …" }],
      summary: "The shop's checkout. Last night it printed some 'payment failed' errors.",
    }),
  },
  fluentBit: {
    w1: { id: "ex-fluent-bit-w1", data: fluentBitPod("fluent-bit-h4n6t", "10.244.1.40", "node01") },
    w2: { id: "ex-fluent-bit-w2", data: fluentBitPod("fluent-bit-c8j2d", "10.244.2.50", "node02") },
  },
};

const fbDs = (n: string): ZoneData => ({
  variant: "daemonset",
  title: "DaemonSet",
  subtitle: "fluent-bit · 2/2",
  summary: `Fluent Bit's copy on ${n}. One per worker; the controlplane is skipped (taint).`,
});

const pod = (c: Card): Item => ({ type: "pod", ...c });

/* ---------- each animation's boxes ---------- */

export const EXAMPLE_BOXES = {
  metrics: [
    {
      area: "w1",
      ns: {
        id: "ex-metrics-ks",
        data: nsZone("kube-system", "metrics-server, installed by the manifest."),
        items: [{ type: "deploy", id: "ex-ms-deploy", w: MS_W, pod: EX.metricsServer }],
      },
    },
    { area: "w1", ns: { id: "ex-metrics-w1", data: DEFAULT, items: [pod(shopWeb)] } },
    { area: "w2", ns: { id: "ex-metrics-w2", data: DEFAULT, items: [pod(shopDb)] } },
  ],
  logs: [{ area: "w1", ns: { id: "ex-logs-ns", data: DEFAULT, items: [pod(EX.webapp1)] } }],
  multi: [{ area: "w2", ns: { id: "ex-multi-ns", data: DEFAULT, items: [pod(EX.webapp2)] } }],
  crash: [{ area: "w2", ns: { id: "ex-crash-ns", data: DEFAULT, items: [pod(EX.api)] } }],
  apidown: [],
  sidecar: [
    { area: "w1", ns: { id: "ex-sidecar-v1", data: DEFAULT, items: [pod(EX.legacyV1)] } },
    { area: "w1", ns: { id: "ex-sidecar-v2", data: DEFAULT, items: [pod(EX.legacyV2)] }, same: true },
  ],
  fluent: [
    {
      area: "w1",
      ns: {
        id: "ex-fluent-w1",
        data: nsZone("logging", "The log shipper."),
        items: [{ type: "ds", id: "ex-fb-ds-w1", data: fbDs("node01"), pod: EX.fluentBit.w1 }],
      },
    },
    {
      area: "w2",
      ns: {
        id: "ex-fluent-w2",
        data: nsZone("logging", "The log shipper."),
        items: [{ type: "ds", id: "ex-fb-ds-w2", data: fbDs("node02"), pod: EX.fluentBit.w2 }],
      },
    },
    { area: "w2", ns: { id: "ex-checkout-ns", data: DEFAULT, items: [pod(EX.checkout)] } },
  ],
} satisfies Record<string, ExampleBox[]>;

export type ExampleName = keyof typeof EXAMPLE_BOXES;

/** Every id in these boxes: namespace boxes, owner boxes and pods. */
export function idsOf(boxes: ExampleBox[]): string[] {
  return boxes.flatMap(({ ns }) => [
    ns.id,
    ...ns.items.flatMap((i) =>
      i.type === "pod" ? [i.id] : i.type === "ds" ? [i.id, i.pod.id] : [i.id, `${i.id}-rs`, i.pod.id],
    ),
  ]);
}
