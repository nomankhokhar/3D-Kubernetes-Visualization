import type { ComponentKind, ConnectionKind, ZoneVariant } from "./types";

type KindTheme = { color: string; icon: string; label: string };

export const KIND_THEME: Record<ComponentKind, KindTheme> = {
  client: { color: "#94a3b8", icon: ">_", label: "Client" },
  apiserver: { color: "#3b82f6", icon: "API", label: "Control plane" },
  etcd: { color: "#f59e0b", icon: "KV", label: "Data store" },
  scheduler: { color: "#a855f7", icon: "SCH", label: "Control plane" },
  controller: { color: "#ec4899", icon: "CM", label: "Control plane" },
  cloud: { color: "#64748b", icon: "CCM", label: "Control plane (cloud only)" },
  kubelet: { color: "#10b981", icon: "KL", label: "Node agent" },
  proxy: { color: "#06b6d4", icon: "KP", label: "Node networking" },
  runtime: { color: "#f97316", icon: "CR", label: "Container runtime" },
  pod: { color: "#84cc16", icon: "POD", label: "Workload" },
  service: { color: "#14b8a6", icon: "SVC", label: "Service (stable IP + DNS name)" },
  loadbalancer: { color: "#38bdf8", icon: "LB", label: "Outside the cluster · cloud" },
  external: { color: "#94a3b8", icon: "EXT", label: "Outside the cluster" },
  namespaces: { color: "#818cf8", icon: "NS", label: "Namespaces" },
};

type ConnectionTheme = { color: string; dashed: boolean; label: string; hint: string };

export const CONNECTION_THEME: Record<ConnectionKind, ConnectionTheme> = {
  request: { color: "#60a5fa", dashed: false, label: "API request", hint: "Client sends a command" },
  watch: { color: "#a78bfa", dashed: true, label: "Watch / report", hint: "Component watches the API server" },
  storage: { color: "#fbbf24", dashed: false, label: "Storage", hint: "Read / write cluster state" },
  runtime: { color: "#fb923c", dashed: false, label: "Runtime", hint: "Start / stop containers" },
  network: { color: "#22d3ee", dashed: true, label: "Pod network", hint: "Traffic between pods" },
  traffic: { color: "#34d399", dashed: false, label: "Service → pod", hint: "Service forwards to targetPort" },
  dns: { color: "#e879f9", dashed: true, label: "DNS lookup", hint: "Name → ClusterIP via CoreDNS" },
};

type ZoneTheme = { color: string; label: string; /** smaller title, for areas inside a machine */ compact?: boolean };

export const ZONE_THEME: Record<ZoneVariant, ZoneTheme> = {
  "control-plane": { color: "#3b82f6", label: "Machine" },
  worker: { color: "#10b981", label: "Machine" },
  "node-components": { color: "#64748b", label: "Area inside a worker", compact: true },
  pods: { color: "#84cc16", label: "Area inside a worker", compact: true },
  "cp-components": { color: "#3b82f6", label: "Area inside the control plane", compact: true },
  namespace: { color: "#818cf8", label: "Namespace", compact: true },
  deployment: { color: "#f472b6", label: "Deployment · owns ReplicaSets", compact: true },
  replicaset: { color: "#c084fc", label: "ReplicaSet · owns Pods", compact: true },
};
