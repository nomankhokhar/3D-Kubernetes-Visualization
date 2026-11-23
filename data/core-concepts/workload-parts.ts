import type { ComponentData, ContainerSpec, Fact, ZoneData } from "@/lib/types";
import { pod } from "./components";

/**
 * Micro view parts: Namespaces, Deployments, ReplicaSets, Pods, Services.
 * Simple words. Source: Kubernetes/2-Certified Kubernetes Administrators/1-Core Concepts.MD
 */

/* ---------- Client ---------- */

export const BROWSER: ComponentData = {
  kind: "client",
  title: "User / browser",
  subtitle: "outside the cluster",
  summary:
    "Someone outside the cluster opening your app. They can't reach pod IPs or ClusterIPs — only a node's IP on the NodePort.",
  points: [
    "URL: http://<any-node-ip>:30080, e.g. http://192.168.1.11:30080.",
    "Any node works, even one with no web pod — kube-proxy forwards it.",
  ],
  commands: ["curl http://192.168.1.11:30080"],
};

/* ---------- Namespaces ---------- */

type NamespaceInput = { name: string; summary: string; points?: string[]; examTrap?: string };

export const namespace = ({ name, summary, points, examTrap }: NamespaceInput): ZoneData => ({
  variant: "namespace",
  title: "Namespace",
  subtitle: name,
  summary,
  points: [
    ...(points ?? []),
    "A namespace is a folder for objects. Names must be unique inside one namespace only.",
    "Namespaces do NOT block network traffic — pods in different namespaces can talk (use NetworkPolicy to block).",
  ],
  commands: [
    `kubectl get all -n ${name}`,
    `kubectl config set-context --current --namespace=${name}`,
  ],
  examTrap:
    examTrap ??
    "Read the question for the namespace! Forget -n and you create the object in default.",
});

/* ---------- Deployment box ⊃ ReplicaSet box ⊃ pods ---------- */

export type WorkloadInput = { name: string; replicas: number; selector: string; image: string; hash: string };

export const deployment = ({ name, replicas, selector, image }: WorkloadInput): ZoneData => ({
  variant: "deployment",
  title: "Deployment",
  subtitle: `${name} · replicas ${replicas}`,
  summary:
    "You create the Deployment. It creates a ReplicaSet, and the ReplicaSet creates the pods. On an update it makes a NEW ReplicaSet and moves pods over slowly (rolling update).",
  points: [
    `replicas: ${replicas} — how many pods you want.`,
    `selector: ${selector} — must match the pod template labels.`,
    `image: ${image}`,
    "Owner chain: Deployment → ReplicaSet → Pod (see ownerReferences).",
    "Drawn on every node that has its pods — it's ONE object, stored in etcd on the control plane.",
  ],
  commands: [
    `kubectl create deployment ${name} --image=${image} --replicas=${replicas}`,
    `kubectl scale deployment ${name} --replicas=5`,
    `kubectl set image deployment/${name} ${name}=${image}`,
    `kubectl rollout undo deployment/${name}`,
  ],
  examTrap:
    "Delete a pod and it comes back — the ReplicaSet replaces it. To remove pods for good, scale down or delete the Deployment.",
});

/** ReplicaSet box. `here` = how many of its pods run on the node it's drawn in. */
export const replicaSet = ({ name, replicas, selector, hash }: WorkloadInput, here: number): ZoneData => ({
  variant: "replicaset",
  title: "ReplicaSet",
  subtitle: `${name}-${hash} · ${here}/${replicas}`,
  summary: `Keeps exactly ${replicas} copies of the pod running, on any nodes. If one dies, it makes a new one. The Deployment created it — don't edit it yourself.`,
  points: [
    `${here} of its ${replicas} pods run on this node. The same ReplicaSet is drawn on every node that has its pods — it's ONE object in etcd.`,
    `Its name = deployment name + hash of the pod template (${name}-${hash}).`,
    `It finds its pods by label: ${selector} + pod-template-hash=${hash}.`,
    "Pod names = ReplicaSet name + random 5 letters.",
  ],
  commands: ["kubectl get rs -A", `kubectl describe rs ${name}-${hash}`],
  examTrap:
    "Editing a ReplicaSet's image does NOT change running pods. Delete the pods (or use a Deployment) to get the new image.",
});

/* ---------- Pods made by a ReplicaSet ---------- */

type ReplicaPodInput = {
  name: string;
  ip: string;
  node: string;
  owner: string;
  containers: ContainerSpec[];
  labels: string[];
};

export function replicaPod({ name, ip, node, owner, containers, labels }: ReplicaPodInput): ComponentData {
  const base = pod(name, ip, containers);
  return {
    ...base,
    subtitle: `Pod · on ${node}`,
    labels,
    points: [
      `Owned by ReplicaSet ${owner}. Delete it → a new pod with a NEW name and NEW IP appears.`,
      `Labels (${labels.join(", ")}) are how the Service and ReplicaSet find this pod.`,
      `Scheduled on ${node} by kube-scheduler; kubelet on ${node} started it.`,
      ...(base.points ?? []),
    ],
    commands: [`kubectl get pods --show-labels -o wide`, ...(base.commands ?? [])],
  };
}

/* ---------- Services ---------- */

type ServiceInput = {
  name: string;
  ns: string;
  type: "ClusterIP" | "NodePort";
  clusterIP: string;
  port: string;
  targetPort: string;
  nodePort?: string;
  selector: string;
};

export function service(s: ServiceInput): ComponentData {
  const dns = `${s.name}.${s.ns}.svc.cluster.local`;
  const facts: Fact[] = [
    { key: "type", value: s.type },
    { key: "port", value: s.port },
    { key: "targetPort", value: s.targetPort },
    ...(s.nodePort ? [{ key: "nodePort", value: s.nodePort }] : []),
    { key: "selector", value: s.selector },
  ];
  return {
    kind: "service",
    title: s.name,
    subtitle: `Service · ${s.type}`,
    ip: s.clusterIP,
    facts,
    summary:
      "A stable front for a group of pods. Pods come and go (new IPs), but the Service keeps the same IP and DNS name, and sends traffic to whichever pods match its selector.",
    points: [
      `DNS name: ${dns} (same namespace: just "${s.name}").`,
      `port ${s.port} = what callers use. targetPort ${s.targetPort} = the container's port.`,
      ...(s.nodePort
        ? [`nodePort ${s.nodePort} = opened on EVERY node's IP (range 30000–32767).`]
        : ["ClusterIP = only reachable from inside the cluster."]),
      `Endpoints = IPs of the ready pods with label ${s.selector}.`,
      "kube-proxy on EVERY node writes the rules that do the forwarding — that's why it's drawn on each node. It's still ONE Service object in etcd.",
    ],
    commands: [
      `kubectl get svc ${s.name} -n ${s.ns}`,
      `kubectl get endpoints ${s.name} -n ${s.ns}`,
      `kubectl expose deployment <deploy> --port=${s.port} --target-port=${s.targetPort} --type=${s.type}`,
    ],
    examTrap: s.nodePort
      ? "kubectl expose can't set the nodePort number. Generate YAML with --dry-run=client -o yaml, add nodePort, then apply."
      : "Service has no endpoints? Its selector doesn't match the pod labels. Compare kubectl get pods --show-labels with the selector.",
  };
}
