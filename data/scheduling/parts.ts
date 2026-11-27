import type { ComponentData, ContainerSpec, Fact, ZoneData } from "@/lib/types";
import { pod } from "../core-concepts/components";

/**
 * Everything on the Scheduling diagram, in simple words.
 * Source: Kubernetes/2-Certified Kubernetes Administrators/2-Scheduling.MD
 */

/* ======================= Control plane ======================= */

export const KUBECTL: ComponentData = {
  kind: "client",
  title: "kubectl",
  subtitle: "you",
  summary:
    "You. Every pod, taint, label, PriorityClass or DaemonSet on this page starts as a kubectl command.",
  points: [
    "Taint a node: kubectl taint nodes node02 spray=mortein:NoSchedule",
    "Label a node: kubectl label nodes node01 disktype=ssd",
    "Find pods by label: kubectl get pods --selector app=db",
  ],
  commands: [
    "kubectl taint nodes node02 spray=mortein:NoSchedule",
    "kubectl taint nodes node02 spray=mortein:NoSchedule-   # remove",
    "kubectl label nodes node01 disktype=ssd",
    "kubectl label nodes node01 disktype-                   # remove",
    "kubectl get pods -o wide                               # NODE column",
  ],
  examTrap:
    "A minus sign at the END removes a taint or label. Check typos with kubectl get nodes --show-labels.",
};

export const API_SERVER: ComponentData = {
  kind: "apiserver",
  title: "kube-apiserver",
  subtitle: "authN → authZ → admission → etcd",
  port: ":6443",
  summary:
    "The front door. Every new pod passes 3 gates here: who are you (authN), are you allowed (authZ), and admission control (change it or reject it). Then it is saved to etcd with NO node yet.",
  points: [
    "The scheduler and kubelets don't get orders pushed — they WATCH the API server.",
    "A Binding (pod → node) is also just an API call to here.",
    "Admission plugins are turned on with --enable-admission-plugins in its static pod YAML.",
  ],
  commands: [
    "grep admission /etc/kubernetes/manifests/kube-apiserver.yaml",
    "kubectl exec -n kube-system kube-apiserver-controlplane -- kube-apiserver -h | grep enable-admission-plugins",
  ],
  examTrap:
    "Editing kube-apiserver.yaml restarts the API server. kubectl fails for ~1 minute — wait, don't panic.",
};

export const ADMISSION: ComponentData = {
  kind: "admission",
  title: "Admission controllers",
  subtitle: "inside kube-apiserver",
  facts: [
    { key: "1 · mutating", value: "LimitRanger" },
    { key: "", value: "Priority" },
    { key: "", value: "ServiceAccount" },
    { key: "", value: "MutatingWebhook" },
    { key: "2 · validating", value: "ResourceQuota" },
    { key: "", value: "NamespaceLifecycle" },
    { key: "", value: "PodSecurity" },
    { key: "", value: "ValidatingWebhook" },
  ],
  summary:
    "A security guard that checks every request AFTER login and permission checks, BEFORE it is saved. Mutating ones can change the object; validating ones can only say yes or no.",
  points: [
    "Order: authN → authZ → MUTATING → schema check → VALIDATING → etcd.",
    "LimitRanger adds default requests/limits. Priority turns priorityClassName into a number.",
    "ResourceQuota rejects a pod that would go over the namespace's total.",
    "Webhooks = your own HTTPS server, called for matching requests (e.g. the image-policy webhook on node03).",
  ],
  commands: [
    "# enable: edit /etc/kubernetes/manifests/kube-apiserver.yaml",
    "- --enable-admission-plugins=NodeRestriction,NamespaceAutoProvision",
    "- --disable-admission-plugins=DefaultStorageClass",
    "kubectl get validatingwebhookconfigurations,mutatingwebhookconfigurations",
  ],
  examTrap:
    "Mutating runs FIRST, validating SECOND. NamespaceAutoProvision (off by default) creates a missing namespace instead of rejecting the request.",
};

export const ETCD: ComponentData = {
  kind: "etcd",
  title: "etcd",
  subtitle: "pods, nodes, taints, classes",
  port: ":2379",
  summary:
    "Stores everything the scheduler reads: every pod (with or without nodeName), every node's labels and taints, PriorityClasses, quotas.",
  points: ["A pod that is not scheduled yet is stored with nodeName empty."],
  commands: ["kubectl get pod <name> -o jsonpath='{.spec.nodeName}'"],
};

export const PRIORITY_CLASSES: ComponentData = {
  kind: "policy",
  title: "PriorityClasses",
  subtitle: "cluster-wide · kubectl get pc",
  facts: [
    { key: "system-node-critical", value: "2000001000" },
    { key: "system-cluster-critical", value: "2000000000" },
    { key: "high-priority", value: "1000000" },
    { key: "low-priority", value: "1000" },
    { key: "(no class)", value: "0" },
  ],
  summary:
    "How important a pod is. Like boarding a plane: high priority boards first (scheduling queue), and if the plane is full, it can bump a lower one off (preemption).",
  points: [
    "Not in any namespace. Your own values must be below 1,000,000,000 (1 billion).",
    "A pod with no priorityClassName gets 0, unless one class has globalDefault: true.",
    "preemptionPolicy: PreemptLowerPriority (default) or Never (go first in the queue, but don't evict anyone).",
    "Pods point at a class with spec.priorityClassName.",
  ],
  commands: [
    "kubectl get priorityclasses",
    "kubectl create priorityclass high-priority --value=1000000 --description='db'",
    "kubectl get pod critical-app -o jsonpath='{.spec.priority}'",
  ],
  examTrap:
    "priorityClassName can't be changed on a running pod. Export the YAML, DELETE the `priority: 0` line, then kubectl replace --force -f.",
};

export const SCHEDULER_ZONE: ZoneData = {
  variant: "scheduler",
  title: "kube-scheduler",
  subtitle: "default-scheduler · 1 profile",
  summary:
    "The matchmaker. It watches for pods with no nodeName whose schedulerName is default-scheduler, and runs each one through 4 steps: Queue → Filter → Score → Bind. Each step is made of plugins — a profile turns plugins on or off.",
  points: [
    "It does NOT start pods. It only writes nodeName (a Binding). The kubelet starts them.",
    "It only looks at REQUESTS, never real usage.",
    "Runs as a static pod: /etc/kubernetes/manifests/kube-scheduler.yaml.",
    "One scheduler can have several profiles (several schedulerNames) — no race between two processes.",
  ],
  commands: [
    "kubectl get pods -n kube-system | grep scheduler",
    "kubectl get events -o wide | grep Scheduled   # SOURCE = which scheduler",
  ],
  examTrap:
    "Scheduler pod broken → every new pod stays Pending with NO events. Fix its manifest, or set nodeName by hand.",
};

const stage = (
  title: string,
  subtitle: string,
  facts: Fact[],
  rest: Omit<ComponentData, "kind" | "title">,
) => ({
  kind: "stage" as const,
  title,
  subtitle,
  facts,
  ...rest,
});

export const STAGE_QUEUE: ComponentData = stage(
  "1 · Queue",
  "pods with no node wait here",
  [
    { key: "plugin", value: "PrioritySort" },
    { key: "waiting", value: "critical-app (prio 0)" },
  ],
  {
    summary:
      "The waiting line. New pods with an empty nodeName wait here. PrioritySort puts the highest priority at the front — like urgent CVs on top of the pile.",
    points: [
      "Pods with nodeName already set never enter the queue — they skip the whole scheduler.",
      "Pods for another scheduler (schedulerName: my-scheduler) are ignored here.",
      "critical-app waits here: no node has room and it has priority 0, so it can't push anyone out.",
    ],
    commands: ["kubectl get pods --field-selector=status.phase=Pending"],
  },
);

export const STAGE_FILTER: ComponentData = stage(
  "2 · Filter",
  "remove nodes that CAN'T run it",
  [
    { key: "NodeName", value: "nodeName set?" },
    { key: "TaintToleration", value: "NoSchedule taints" },
    { key: "NodeAffinity", value: "nodeSelector, required" },
    { key: "NodeResourcesFit", value: "free CPU / memory" },
  ],
  {
    summary:
      "The must-haves. Every node is checked; a node that fails ANY plugin is crossed out. If none is left, the pod stays Pending and the event says why.",
    points: [
      "Taint NoSchedule without a matching toleration → crossed out.",
      "nodeSelector / affinity requiredDuringScheduling label not on the node → crossed out.",
      "Requests bigger than (allocatable − already requested) → crossed out: 'Insufficient cpu'.",
      "Nothing left → PostFilter: DefaultPreemption looks for lower-priority pods to evict.",
    ],
    commands: ["kubectl describe pod <pod>   # Events: 0/4 nodes are available: ..."],
    examTrap:
      "Read the FailedScheduling event: it lists every reason, e.g. '1 node(s) had untolerated taint {spray: mortein}, 2 Insufficient cpu'.",
  },
);

export const STAGE_SCORE: ComponentData = stage(
  "3 · Score",
  "rank the nodes that are left",
  [
    { key: "NodeResourcesFit", value: "most free room" },
    { key: "NodeAffinity", value: "preferred + weight" },
    { key: "TaintToleration", value: "PreferNoSchedule" },
    { key: "ImageLocality", value: "image already there" },
  ],
  {
    summary:
      "The nice-to-haves. Each plugin gives every remaining node points; the highest total wins. Soft rules live here, so they can never make a pod Pending.",
    points: [
      "preferredDuringScheduling affinity adds its weight (1–100) to matching nodes.",
      "PreferNoSchedule taints only LOWER a node's score.",
      "Default: spread pods out (LeastAllocated). A custom profile can pack them (MostAllocated).",
    ],
  },
);

export const STAGE_BIND: ComponentData = stage(
  "4 · Bind",
  "write the choice",
  [
    { key: "plugin", value: "DefaultBinder" },
    { key: "writes", value: "spec.nodeName" },
  ],
  {
    summary:
      "Sends a Binding to the API server: pod → node. Now the pod has a nodeName, and that node's kubelet takes over. The scheduler's job is done.",
    points: ["You can do this step yourself: POST a Binding object for a Pending pod."],
    commands: [
      "kubectl apply -f - <<EOF",
      "apiVersion: v1",
      "kind: Binding",
      "metadata: { name: nginx }",
      "target: { apiVersion: v1, kind: Node, name: node01 }",
      "EOF",
    ],
    examTrap:
      "nodeName can only be set when the pod is CREATED. For a Pending pod, use a Binding or delete & recreate.",
  },
);

export const CONTROLLER_MANAGER: ComponentData = {
  kind: "controller",
  title: "kube-controller-manager",
  subtitle: "DaemonSet + ReplicaSet controllers",
  port: ":10257",
  summary:
    "The fixer. For scheduling, two loops matter: the ReplicaSet controller makes pods for Deployments, and the DaemonSet controller makes ONE pod per node that its tolerations allow.",
  points: [
    "DaemonSet pods still go through the scheduler, but each one gets node affinity for exactly one node.",
    "The taint-eviction loop removes running pods from nodes with a NoExecute taint they don't tolerate.",
  ],
  commands: ["kubectl get ds -A", "kubectl get rs -A"],
};

export const CP_NODE: ComponentData = nodeInfo("controlplane", [
  { key: "label", value: "node-role…/control-plane" },
  { key: "taint", value: "control-plane:NoSchedule" },
  { key: "cpu", value: "2 · requested 1.4" },
]);

export const MANIFESTS_CP: ComponentData = {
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
    "The control plane is made of static pods. The kubelet on this machine reads these files and runs them — no API server or scheduler needed (they ARE the API server and scheduler).",
  points: [
    "Edit a file → kubelet restarts that pod within ~1 minute.",
    "kubectl shows them as mirror pods named <name>-controlplane (read-only).",
  ],
  commands: ["ls /etc/kubernetes/manifests", "grep staticPodPath /var/lib/kubelet/config.yaml"],
  examTrap:
    "'Cluster broken, fix it' tasks: a typo in one of these files. Check crictl ps -a and the container logs.",
};

/* ======================= Worker parts ======================= */

export function nodeInfo(name: string, facts: Fact[]): ComponentData {
  return {
    kind: "node",
    title: name,
    subtitle: "Node object · what the scheduler reads",
    facts,
    summary:
      "What the scheduler knows about this machine: its labels (for nodeSelector / affinity), its taints (to repel pods) and how much CPU/memory is still free to REQUEST.",
    points: [
      "Labels attract: a pod's nodeSelector or affinity must match them.",
      "Taints repel: like a sign on the door — only pods with a matching toleration (a pass) may enter.",
      "NoSchedule = new pods blocked. PreferNoSchedule = avoided if possible. NoExecute = blocked AND running pods evicted.",
      "Free = allocatable − sum of requests of pods already here (not real usage).",
    ],
    commands: [
      `kubectl describe node ${name} | grep -A3 Taints`,
      `kubectl get node ${name} --show-labels`,
      `kubectl describe node ${name} | grep -A8 "Allocated resources"`,
    ],
    examTrap: "Changing a label or a NoSchedule taint does NOT move running pods. Only NoExecute evicts.",
  };
}

export const KUBELET: ComponentData = {
  kind: "kubelet",
  title: "kubelet",
  subtitle: "runs pods bound to this node",
  port: ":10250",
  summary:
    "Watches the API server for pods whose nodeName is THIS node and starts them. It also runs static pods straight from files on disk, without asking anyone.",
  points: [
    "Static pod folder: staticPodPath in /var/lib/kubelet/config.yaml (usually /etc/kubernetes/manifests).",
    "Kills a container that goes over its MEMORY limit (OOMKilled); CPU over the limit is only slowed down.",
  ],
  commands: ["ps -ef | grep kubelet   # find --config", "grep staticPodPath /var/lib/kubelet/config.yaml"],
  examTrap: "kubelet is a systemd service, not a pod: systemctl status kubelet.",
};

export const CONTAINERD: ComponentData = {
  kind: "runtime",
  title: "containerd",
  subtitle: "starts the containers",
  summary:
    "The kubelet asks containerd (over CRI) to pull images and start containers. It enforces CPU/memory limits with cgroups.",
  commands: ["crictl ps", "crictl pods"],
};

export const STATIC_PATH_W1: ComponentData = {
  kind: "file",
  title: "/etc/kubernetes/manifests",
  subtitle: "staticPodPath on node01",
  facts: [{ key: "", value: "static-busybox.yaml" }],
  summary:
    "Drop a pod YAML in this folder and the kubelet runs it — no API server, no scheduler. Delete the file and the pod is gone.",
  points: [
    "Only kind: Pod works here (no Deployments).",
    "The folder can be changed! Always check staticPodPath in the kubelet config.",
  ],
  commands: [
    "kubectl run static-busybox --image=busybox --restart=Never \\",
    "  --dry-run=client -o yaml --command -- sleep 1000 \\",
    "  > /etc/kubernetes/manifests/static-busybox.yaml",
    "rm /etc/kubernetes/manifests/static-busybox.yaml   # delete it",
  ],
  examTrap:
    "kubectl apply makes a NORMAL pod. A static pod only comes from a file in this folder — on the right node (ssh node01 first).",
};

/* ======================= Pods ======================= */

type SchedPodInput = {
  name: string;
  ip: string;
  node: string;
  containers: ContainerSpec[];
  facts: Fact[];
  labels?: string[];
  subtitle?: string;
  status?: string;
  summary: string;
  points?: string[];
  commands?: string[];
  examTrap?: string;
};

/** A pod with the fields the scheduler looks at shown as rows. */
export function schedPod(p: SchedPodInput): ComponentData {
  const base = pod(p.name, p.ip, p.containers);
  return {
    ...base,
    subtitle: p.subtitle ?? `Pod · on ${p.node}`,
    facts: p.facts,
    labels: p.labels,
    status: p.status,
    summary: p.summary,
    points: [...(p.points ?? []), ...(base.points ?? []).slice(0, 1)],
    commands: [...(p.commands ?? []), `kubectl get pod ${p.name} -o wide`],
    examTrap: p.examTrap ?? base.examTrap,
  };
}

/* ======================= Namespace / owner boxes ======================= */

export const nsZone = (name: string, summary: string, points: string[] = []): ZoneData => ({
  variant: "namespace",
  title: "Namespace",
  subtitle: name,
  summary,
  points,
  commands: [`kubectl get pods -n ${name} -o wide`],
});

export const daemonSet = (
  name: string,
  nodes: string,
  summary: string,
  points: string[],
  trap?: string,
): ZoneData => ({
  variant: "daemonset",
  title: "DaemonSet",
  subtitle: `${name} · ${nodes}`,
  summary,
  points: [
    ...points,
    "No replicas field: number of pods = number of nodes it may run on.",
    "New node joins → it gets a pod automatically. Node removed → its pod is cleaned up.",
  ],
  commands: [
    `kubectl get ds ${name} -n kube-system   # DESIRED = nodes`,
    "# no 'kubectl create daemonset': make a Deployment YAML, change kind, delete replicas/strategy",
    "kubectl create deployment x --image=nginx --dry-run=client -o yaml > ds.yaml",
  ],
  examTrap:
    trap ??
    "A DaemonSet respects taints: without a toleration it skips the controlplane (and any tainted node).",
});
