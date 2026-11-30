import type { ComponentData, ContainerSpec, Fact, ZoneData } from "@/lib/types";
import { pod } from "../core-concepts/components";

/**
 * Everything on the Logging & Monitoring diagram, in simple words.
 * Source: Kubernetes/2-Certified Kubernetes Administrators/3.Logging-Monitoring.MD
 */

/* ======================= You ======================= */

export const KUBECTL: ComponentData = {
  kind: "client",
  title: "kubectl",
  subtitle: "you",
  summary:
    "You. kubectl top and kubectl logs both go to the API server first. kubectl never talks to a node, a log file or metrics-server directly.",
  points: [
    "kubectl top → API server → metrics-server (numbers it keeps in memory).",
    "kubectl logs → API server → that node's kubelet → the log file on the node's disk.",
    "If the API server is down, BOTH stop working. Then ssh to the node and use crictl / journalctl.",
  ],
  commands: [
    "kubectl top nodes",
    "kubectl top pods -A --sort-by=cpu",
    "kubectl logs <pod> -c <container>",
    "kubectl logs <pod> --previous",
  ],
  examTrap: "kubectl top shows USAGE right now, not requests or limits. Requests: kubectl describe node.",
};

/* ======================= Control plane ======================= */

export const API_SERVER: ComponentData = {
  kind: "apiserver",
  title: "kube-apiserver",
  subtitle: "serves metrics.k8s.io + proxies logs",
  port: ":6443",
  summary:
    "The front door. For kubectl top it forwards the request to metrics-server (through the APIService). For kubectl logs it calls the kubelet on the pod's node at :10250 and streams the answer back.",
  points: [
    "Metrics and logs are NOT stored in etcd. Metrics live in metrics-server's memory, logs on each node's disk.",
    "It runs as a static pod. If it crashes, kubectl stops working — even kubectl logs.",
  ],
  commands: [
    "kubectl get --raw /apis/metrics.k8s.io/v1beta1/nodes",
    "kubectl logs -n kube-system kube-apiserver-controlplane",
  ],
  examTrap:
    "'The connection to the server …:6443 was refused' = the API server is down. ssh controlplane, then crictl ps -a and crictl logs.",
};

export const ETCD: ComponentData = {
  kind: "etcd",
  title: "etcd",
  subtitle: "objects only — no metrics, no logs",
  port: ":2379",
  summary:
    "Stores every object (pods, Deployments, the APIService…). It does NOT store CPU numbers or log lines: those would be far too many writes.",
  points: ["Events (kubectl get events) ARE stored here, but only for ~1 hour."],
  commands: ["kubectl get events --sort-by=.metadata.creationTimestamp"],
};

export const APISERVICE: ComponentData = {
  kind: "apiservice",
  title: "v1beta1.metrics.k8s.io",
  subtitle: "APIService · made by the install",
  facts: [
    { key: "group", value: "metrics.k8s.io" },
    { key: "service", value: "kube-system/metrics-server" },
    { key: "status", value: "Available: True" },
  ],
  summary:
    "A signpost inside the API server: 'requests for /apis/metrics.k8s.io go to the Service metrics-server'. The Metrics Server manifest creates it. That's how kubectl top reaches metrics-server.",
  points: [
    "This is API aggregation: a pod adds a new API to the API server.",
    "Available: False → kubectl top fails with 'Metrics API not available'.",
  ],
  commands: [
    "kubectl get apiservice v1beta1.metrics.k8s.io",
    "kubectl describe apiservice v1beta1.metrics.k8s.io",
  ],
  examTrap: "kubectl top fails? Check this APIService's status, then the metrics-server pod's logs.",
};

export const CONTROLLER_MANAGER: ComponentData = {
  kind: "controller",
  title: "kube-controller-manager",
  subtitle: "HPA controller reads metrics",
  port: ":10257",
  summary:
    "The HorizontalPodAutoscaler (HPA) controller lives here. Every 15s it reads pod CPU/memory from metrics.k8s.io and changes a Deployment's replicas.",
  points: [
    "No metrics-server → the HPA shows <unknown> targets and never scales.",
    "HPA compares usage with REQUESTS: 'cpu 80%' = 80% of the pod's request.",
  ],
  commands: ["kubectl autoscale deployment web --cpu-percent=80 --min=2 --max=5", "kubectl get hpa"],
};

export const MANIFESTS: ComponentData = {
  kind: "file",
  title: "/etc/kubernetes/manifests",
  subtitle: "static pods of the control plane",
  facts: [
    { key: "", value: "kube-apiserver.yaml" },
    { key: "", value: "etcd.yaml" },
    { key: "", value: "kube-scheduler.yaml" },
    { key: "", value: "kube-controller-manager.yaml" },
  ],
  summary:
    "The control plane runs as static pods from these files. A typo here can kill the API server — then you read its logs with crictl, not kubectl.",
  points: ["Save a file → the kubelet restarts that pod within about a minute."],
  commands: ["ls /etc/kubernetes/manifests", "vi /etc/kubernetes/manifests/kube-apiserver.yaml"],
  examTrap: "After editing kube-apiserver.yaml, wait 1–2 minutes before you decide kubectl is broken.",
};

/* ======================= Node software (every machine) ======================= */

export const kubelet = (node: string): ComponentData => ({
  kind: "kubelet",
  title: "kubelet",
  subtitle: "cAdvisor built in",
  port: ":10250",
  facts: [
    { key: "metrics", value: "/metrics/resource" },
    { key: "logs", value: "/containerLogs/…" },
    { key: "runs as", value: "systemd service" },
  ],
  summary: `${node}'s agent. Its built-in cAdvisor measures the CPU and memory of every container. It hands those numbers to metrics-server, and reads log files for kubectl logs — both on port 10250.`,
  points: [
    "cAdvisor = 'container advisor': measures each container's CPU, memory, disk and network.",
    "kubectl logs → API server → this kubelet → the log file on this node.",
    "The kubelet is NOT a pod: its own logs are in the systemd journal.",
  ],
  commands: ["systemctl status kubelet", "journalctl -u kubelet -f"],
  examTrap: "Node NotReady? Check the kubelet: systemctl status kubelet, then journalctl -u kubelet.",
});

export const containerd = (node: string): ComponentData => ({
  kind: "runtime",
  title: "containerd",
  subtitle: "saves each container's stdout",
  summary: `Runs the containers on ${node}. Everything a container prints to stdout / stderr, containerd writes to a file under /var/log/pods on this node.`,
  points: [
    "crictl talks to containerd directly — it works even when the API server is down.",
    "crictl ps -a also shows containers that exited (crashed).",
  ],
  commands: ["crictl ps -a", "crictl logs <container-id>", "crictl pods"],
  examTrap: "crictl, not docker: CKA clusters use containerd. crictl logs takes a CONTAINER id.",
});

export const logFiles = (node: string, facts: Fact[]): ComponentData => ({
  kind: "logfile",
  title: "/var/log/pods",
  subtitle: `container logs on ${node}'s disk`,
  facts,
  summary:
    "One folder per pod, one sub-folder per container, one file per container start (0.log, 1.log after a restart). /var/log/containers has a short link to each file.",
  points: [
    "Path: /var/log/pods/<namespace>_<pod>_<uid>/<container>/0.log",
    "The kubelet keeps the CURRENT and the PREVIOUS container's file — that's what --previous reads.",
    "Files are rotated at 10Mi by default (containerLogMaxSize) and deleted with the pod.",
    "Log agents like Fluent Bit read these files (hostPath /var/log).",
  ],
  commands: ["ls /var/log/pods", "ls -l /var/log/containers", "tail -f /var/log/containers/<pod>_*.log"],
  examTrap: "Pod deleted → this folder is deleted → kubectl logs has nothing. Keep logs with a log agent.",
});

export const JOURNAL: ComponentData = {
  kind: "journal",
  title: "journald",
  subtitle: "logs of systemd services",
  facts: [
    { key: "kubelet", value: "journalctl -u kubelet" },
    { key: "containerd", value: "journalctl -u containerd" },
  ],
  summary:
    "The kubelet and containerd are systemd services, not pods. Their logs go to the systemd journal, so kubectl logs can never show them.",
  points: ["-f follows live, --since '10 min ago' cuts old lines, --no-pager prints everything."],
  commands: ["journalctl -u kubelet -f", "journalctl -u kubelet --since '10 min ago' --no-pager"],
  examTrap: "'kubelet isn't starting pods' → journalctl -u kubelet, not kubectl logs.",
};

/* ======================= Outside the cluster ======================= */

export const LOKI: ComponentData = {
  kind: "external",
  title: "Loki + Grafana",
  subtitle: "log store · keeps logs after pods die",
  facts: [
    { key: "receives", value: "from Fluent Bit" },
    { key: "search", value: "Grafana (LogQL)" },
    { key: "keeps", value: "e.g. 30 days" },
  ],
  summary:
    "Where logs go to survive. Fluent Bit on every node sends each new log line here, with the pod's name, namespace and labels. Search them later in Grafana, even for pods that are long gone.",
  points: [
    "Same idea, other tools: Elasticsearch + Kibana (EFK), or a cloud service.",
    'Search example: {namespace="default", pod="checkout"} |= "payment failed"',
  ],
  commands: ["helm install loki grafana/loki -n logging"],
  examTrap: "Not on the CKA exam itself — but know WHY: Kubernetes keeps no logs after a pod is deleted.",
};

export const PROMETHEUS: ComponentData = {
  kind: "external",
  title: "Prometheus + Grafana",
  subtitle: "metrics WITH history (optional)",
  optional: true,
  facts: [
    { key: "scrapes", value: "kubelets, pods" },
    { key: "+", value: "kube-state-metrics" },
    { key: "keeps", value: "weeks of history" },
  ],
  summary:
    "The dashcam: it records metrics over time, so you can ask 'what happened at 3 am?'. kube-state-metrics adds object facts (e.g. 'Deployment web: 2 of 3 replicas ready'). Grafana draws the dashboards.",
  points: [
    "metrics-server = speedometer (now). Prometheus = dashcam (history).",
    "Prometheus does not need metrics-server; it scrapes the kubelets itself.",
  ],
  commands: ["helm install monitoring prometheus-community/kube-prometheus-stack -n monitoring"],
};

/* ======================= Pods ======================= */

type PodInput = {
  name: string;
  ip: string;
  node: string;
  containers: ContainerSpec[];
  facts?: Fact[];
  labels?: string[];
  subtitle?: string;
  status?: string;
  summary: string;
  points?: string[];
  commands?: string[];
  examTrap?: string;
};

/** A pod card with the logging/metrics facts as rows. */
export function logPod(p: PodInput): ComponentData {
  const base = pod(p.name, p.ip, p.containers);
  return {
    ...base,
    subtitle: p.subtitle ?? `Pod · on ${p.node}`,
    facts: p.facts,
    labels: p.labels,
    status: p.status,
    summary: p.summary,
    points: p.points ?? base.points,
    commands: [
      ...(p.commands ?? []),
      `kubectl logs ${p.name}${p.containers.length > 1 ? ` -c ${p.containers[0].name}` : ""}`,
    ],
    examTrap: p.examTrap ?? base.examTrap,
  };
}

export const metricsServerPod = (name: string, ip: string): ComponentData =>
  logPod({
    name,
    ip,
    node: "node01",
    containers: [{ name: "metrics-server", image: "metrics-server:v0.7", port: 10250 }],
    facts: [
      { key: "scrapes", value: "every kubelet · 15s" },
      { key: "keeps", value: "latest only, in RAM" },
    ],
    summary:
      "The speedometer. Every 15 seconds it asks every kubelet for CPU and memory numbers and keeps only the latest ones, in memory. kubectl top and the HPA read them through the API server.",
    points: [
      "No disk, no history: restart it and the numbers start again from zero.",
      "One per cluster, in kube-system. Installed with one kubectl apply.",
      "x509 errors in its logs on a lab cluster → add --kubelet-insecure-tls to its args (labs only).",
    ],
    commands: [
      "kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml",
      "kubectl get deploy metrics-server -n kube-system",
      `kubectl logs -n kube-system ${name}`,
    ],
    examTrap:
      "'error: Metrics API not available' = metrics-server missing or not Ready yet (give it ~1 minute).",
  });

export const fluentBitPod = (name: string, ip: string, node: string): ComponentData =>
  logPod({
    name,
    ip,
    node,
    containers: [{ name: "fluent-bit", image: "fluent/fluent-bit:3" }],
    facts: [
      { key: "reads", value: "/var/log/containers" },
      { key: "mount", value: "hostPath /var/log" },
      { key: "sends to", value: "Loki" },
    ],
    summary: `The log shipper on ${node}. It mounts the node's /var/log folder, reads every new line in every container's log file, adds the pod name, namespace and labels, and sends it to Loki.`,
    points: [
      "A DaemonSet: one copy per node, so every node's logs are collected.",
      "No toleration for the control-plane taint → no copy on the controlplane (add one to collect its logs too).",
    ],
    commands: ["kubectl get ds -n logging", "kubectl logs -n logging -l app=fluent-bit"],
  });

/* ======================= Boxes ======================= */

export const nsZone = (name: string, summary: string): ZoneData => ({
  variant: "namespace",
  title: "Namespace",
  subtitle: name,
  summary,
  commands: [`kubectl get pods -n ${name} -o wide`, `kubectl logs -n ${name} <pod>`],
});

export const FLUENT_BIT_DS: ZoneData = {
  variant: "daemonset",
  title: "DaemonSet",
  subtitle: "fluent-bit · 2/2",
  summary:
    "One Fluent Bit pod on every node it may run on. Both workers have one; the controlplane is skipped because of its taint.",
  points: [
    "New node joins → it gets a Fluent Bit pod automatically, so its logs are shipped too.",
    "tolerations: [{ key: node-role.kubernetes.io/control-plane, effect: NoSchedule }] adds the controlplane.",
  ],
  commands: ["kubectl get ds fluent-bit -n logging   # DESIRED = nodes"],
};

export const CP_ZONE: ZoneData = {
  variant: "control-plane",
  title: "Control Plane",
  subtitle: "controlplane · 192.168.1.10",
  summary:
    "Serves kubectl top and kubectl logs. It also runs a kubelet and containerd, and its parts (API server, etcd…) write log files to /var/log/pods just like any pod.",
  commands: ["kubectl get pods -n kube-system", "ssh controlplane && crictl ps -a"],
};

export const COMP_AREA: ZoneData = {
  variant: "cp-components",
  title: "Control plane components",
  summary:
    "Static pods started by this machine's kubelet. Their logs: kubectl logs -n kube-system <name>-controlplane, or crictl logs when the API server is down.",
};

export const nodeArea = (name: string): ZoneData => ({
  variant: "node-components",
  title: "Node",
  subtitle: name,
  summary: `${name}'s software: the kubelet (with cAdvisor), containerd, the container log files, and the systemd journal for the kubelet's own logs.`,
});

export const PODS_AREA: ZoneData = {
  variant: "pods",
  title: "Pods",
  summary: "Pods on this node. Each container's stdout ends up in a file in /var/log/pods on this node.",
  commands: ["kubectl get pods -A -o wide --field-selector spec.nodeName=<node>"],
};

export const workerZone = (name: string, ip: string): ZoneData => ({
  variant: "worker",
  title: "Worker Node",
  subtitle: `${name} · ${ip}`,
  summary: `A machine that runs pods. Its kubelet reports CPU/memory to metrics-server and serves its pods' log files to the API server.`,
  commands: [`kubectl top node ${name}`, `kubectl describe node ${name}`],
});
