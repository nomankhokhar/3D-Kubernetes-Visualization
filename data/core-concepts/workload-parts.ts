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
    "Someone outside the cluster opening your app. They can't reach pod IPs or ClusterIPs — only a node's IP on a NodePort, or a cloud load balancer.",
  points: [
    "NodePort: http://<any-node-ip>:30080, e.g. http://192.168.1.11:30080.",
    "Any node works, even one with no web pod — kube-proxy forwards it.",
    "LoadBalancer: http://203.0.113.10 — the cloud load balancer picks a node for you.",
  ],
  commands: ["curl http://192.168.1.11:30080", "curl http://203.0.113.10"],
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
  commands: [`kubectl get all -n ${name}`, `kubectl config set-context --current --namespace=${name}`],
  examTrap:
    examTrap ?? "Read the question for the namespace! Forget -n and you create the object in default.",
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
    "ReplicationController is the old version: same job, but only equality selectors. ReplicaSet adds set-based selectors (In, NotIn) — use ReplicaSet.",
  ],
  commands: [
    "kubectl get rs -A",
    `kubectl describe rs ${name}-${hash}`,
    `kubectl scale rs ${name}-${hash} --replicas=5`,
  ],
  examTrap:
    "Editing a ReplicaSet's image does NOT change running pods. Delete the pods (or use a Deployment) to get the new image. Old ReplicationController (apiVersion v1) uses plain `selector:`; ReplicaSet (apps/v1) needs `selector.matchLabels` that matches the template labels.",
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

/** A pod made directly (kubectl run) — no Deployment / ReplicaSet owns it. */
export function nakedPod({
  name,
  ip,
  node,
  containers,
  labels,
}: Omit<ReplicaPodInput, "owner">): ComponentData {
  const base = pod(name, ip, containers);
  return {
    ...base,
    subtitle: `Pod · on ${node} · no owner`,
    labels,
    points: [
      "Made with kubectl run — nothing owns it. Delete it and it's gone for good (no ReplicaSet brings it back).",
      `kubectl run adds the label ${labels[0]} by itself.`,
      ...(base.points ?? []),
    ],
    commands: ["kubectl run nginx --image=nginx", ...(base.commands ?? [])],
    examTrap:
      "A bare pod is NOT recreated when deleted or when its node dies. Use a Deployment for anything that must stay up.",
  };
}

/* ---------- Services ---------- */

type ServiceType = "ClusterIP" | "NodePort" | "LoadBalancer" | "ExternalName";

type ServiceInput = {
  name: string;
  ns: string;
  type: ServiceType;
  clusterIP?: string;
  port?: string;
  targetPort?: string;
  nodePort?: string;
  selector?: string;
  /** Pod IP:port behind the Service (kept up to date by the EndpointSlice controller). */
  endpoints?: string[];
  /** LoadBalancer: the address the cloud gives you. */
  externalIP?: string;
  /** ExternalName: the outside DNS name it points to. */
  externalName?: string;
};

const TYPE_NOTE: Record<ServiceType, string> = {
  ClusterIP: "ClusterIP (the default) = only reachable from inside the cluster.",
  NodePort: "NodePort = ClusterIP + a port (30000–32767) opened on EVERY node's IP.",
  LoadBalancer:
    "LoadBalancer = NodePort + a real cloud load balancer in front. cloud-controller-manager asks the cloud for it. On a lab cluster with no cloud, EXTERNAL-IP stays <pending>.",
  ExternalName:
    "ExternalName = just a DNS alias (CNAME) to a name outside the cluster. No selector, no pods, no ClusterIP, no kube-proxy rules.",
};

const TYPE_TRAP: Record<ServiceType, string> = {
  ClusterIP:
    "Service has no endpoints? Its selector doesn't match the pod labels. Compare kubectl get pods --show-labels with the selector.",
  NodePort:
    "kubectl expose can't set the nodePort number. Generate YAML with --dry-run=client -o yaml, add nodePort, then apply.",
  LoadBalancer:
    "EXTERNAL-IP <pending> on a lab cluster is normal — there's no cloud to make the load balancer. NodePort still works.",
  ExternalName:
    "ExternalName has no ClusterIP and no endpoints — kubectl get endpoints shows nothing. That's expected.",
};

export function service(s: ServiceInput): ComponentData {
  const dns = `${s.name}.${s.ns}.svc.cluster.local`;
  const external = s.type === "ExternalName";
  const facts: Fact[] = external
    ? [
        { key: "type", value: s.type },
        { key: "externalName", value: s.externalName ?? "" },
      ]
    : [
        { key: "type", value: s.type },
        ...(s.externalIP ? [{ key: "external IP", value: s.externalIP }] : []),
        { key: "port", value: s.port ?? "" },
        { key: "targetPort", value: s.targetPort ?? "" },
        ...(s.nodePort ? [{ key: "nodePort", value: s.nodePort }] : []),
        { key: "selector", value: s.selector ?? "" },
        ...(s.endpoints ?? []).map((e, i) => ({ key: i === 0 ? "endpoints" : "", value: e })),
      ];
  return {
    kind: "service",
    title: s.name,
    subtitle: `Service · ${s.type}`,
    ...(s.clusterIP && { ip: s.clusterIP }),
    facts,
    summary: external
      ? `A DNS alias. Pods that ask for ${s.name}.${s.ns} get a CNAME to ${s.externalName}. Handy to point at an outside database without hard-coding its name.`
      : "A stable front for a group of pods. Pods come and go (new IPs), but the Service keeps the same IP and DNS name, and sends traffic to whichever pods match its selector.",
    points: [
      `DNS name: ${dns} (same namespace: just "${s.name}").`,
      TYPE_NOTE[s.type],
      ...(external
        ? []
        : [
            `port ${s.port} = what callers use. targetPort ${s.targetPort} = the container's port${s.port === s.targetPort ? "" : " (they can differ!)"}.`,
            `Endpoints = the IP:port of every READY pod with label ${s.selector} — on any node. A pod that fails its readiness probe is taken out.`,
            "kube-proxy on EVERY node writes the rules that do the forwarding — that's why it's drawn on each node. It's still ONE Service object in etcd.",
          ]),
    ],
    commands: external
      ? [
          `kubectl get svc ${s.name} -n ${s.ns}`,
          `kubectl create service externalname ${s.name} --external-name=${s.externalName}`,
        ]
      : [
          `kubectl get svc ${s.name} -n ${s.ns}`,
          `kubectl get endpoints ${s.name} -n ${s.ns}`,
          `kubectl expose deployment <deploy> --port=${s.port} --target-port=${s.targetPort} --type=${s.type}`,
        ],
    examTrap: TYPE_TRAP[s.type],
  };
}

/* ---------- Outside the cluster ---------- */

export const CLOUD_LB: ComponentData = {
  kind: "loadbalancer",
  title: "Cloud load balancer",
  subtitle: "made by the cloud, not k8s",
  port: "203.0.113.10:80",
  summary:
    "A real load balancer from AWS / Azure / GCP. When you create a LoadBalancer Service, cloud-controller-manager asks the cloud to make one. It sends traffic to the Service's nodePort on the nodes.",
  points: [
    "Users hit the load balancer's IP on port 80 — no node IPs or high ports needed.",
    "Load balancer → any node : nodePort → kube-proxy rules → a pod.",
    "One load balancer per Service = expensive. Ingress shares one for many apps (chapter 8).",
  ],
  commands: ["kubectl get svc nginx-lb   # EXTERNAL-IP column"],
  examTrap: "No cloud (kubeadm / lab)? EXTERNAL-IP stays <pending> forever. It still works as a NodePort.",
};

export const EXTERNAL_DB: ComponentData = {
  kind: "external",
  title: "db.example.com",
  subtitle: "outside the cluster",
  summary:
    "A database that lives outside Kubernetes. The ExternalName Service gives it an in-cluster name, so pods can use payments-db.backend and you can move the database later without changing the app.",
  commands: ["kubectl exec -it <pod> -- nslookup payments-db.backend"],
};

export const NAMESPACE_LIST: ComponentData = {
  kind: "namespaces",
  title: "Namespaces",
  subtitle: "kubectl get ns · stored in etcd",
  facts: [
    { key: "default", value: "no -n given" },
    { key: "kube-system", value: "k8s parts" },
    { key: "kube-public", value: "readable by all" },
    { key: "kube-node-lease", value: "node heartbeats" },
    { key: "frontend", value: "web app" },
    { key: "backend", value: "redis + db" },
  ],
  summary:
    "Every cluster starts with four namespaces. The rest (frontend, backend) are ones you make. A namespace is a folder for objects — not a place on a node.",
  points: [
    "default — where objects go when you don't give -n.",
    "kube-system — Kubernetes' own parts: CoreDNS, kube-proxy, control plane static pods.",
    "kube-public — readable even without login; holds the cluster-info ConfigMap.",
    "kube-node-lease — one Lease per node, renewed every ~10s as a heartbeat. Stops renewing → node goes NotReady.",
    "Deleting a namespace deletes EVERYTHING inside it.",
  ],
  commands: [
    "kubectl get ns",
    "kubectl create namespace dev",
    "kubectl get all -A        # every namespace",
    "kubectl get lease -n kube-node-lease",
  ],
  examTrap:
    "Nodes, PersistentVolumes and Namespaces themselves are NOT in any namespace. Check with kubectl api-resources --namespaced=false.",
};
