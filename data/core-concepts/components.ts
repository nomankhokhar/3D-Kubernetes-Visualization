import type { ComponentData, ContainerSpec, ZoneData } from "@/lib/types";

/**
 * What each Kubernetes part is, in simple words.
 * Source: Kubernetes/2-Certified Kubernetes Administrators/1-Core Concepts.MD
 */

const etcdFlags = [
  "  --endpoints=https://127.0.0.1:2379 \\",
  "  --cacert=/etc/kubernetes/pki/etcd/ca.crt \\",
  "  --cert=/etc/kubernetes/pki/etcd/server.crt \\",
  "  --key=/etc/kubernetes/pki/etcd/server.key",
];

export const CP_COMPONENTS_AREA: ZoneData = {
  variant: "cp-components",
  title: "Control plane components",
  summary:
    "The brain's parts. On kubeadm clusters each one is a static pod in kube-system, started by the control plane's kubelet from /etc/kubernetes/manifests.",
  commands: ["ls /etc/kubernetes/manifests", "kubectl get pods -n kube-system"],
};

export const CP_PODS_AREA: ZoneData = {
  variant: "pods",
  title: "Pods",
  summary:
    "Pods running on the control plane machine. On lab clusters CoreDNS often runs here. (The control plane parts themselves are static pods too.)",
  commands: ["kubectl get pods -n kube-system -o wide"],
};

export const CONTROL_PLANE_ZONE: ZoneData = {
  variant: "control-plane",
  title: "Control Plane",
  subtitle: "controlplane · 192.168.1.10",
  summary:
    "The brain of the cluster. It decides what should run and where, and stores the whole cluster state. It does not run your apps.",
  points: [
    "Runs kube-apiserver, etcd, kube-scheduler and kube-controller-manager.",
    "On kubeadm clusters these run as static pods from /etc/kubernetes/manifests.",
    "It also has a kubelet and container runtime, to start those static pods.",
  ],
  commands: ["kubectl get pods -n kube-system", "ls /etc/kubernetes/manifests"],
  examTrap:
    "Control plane parts show up as pods in kube-system. If one is broken, check its YAML in /etc/kubernetes/manifests — kubelet restarts it when you save.",
};

export const workerZone = (name: string, ip: string): ZoneData => ({
  variant: "worker",
  title: "Worker Node",
  subtitle: `${name} · ${ip}`,
  summary: "The muscle of the cluster. A machine (VM or server) where your app pods actually run.",
  points: [
    "kubelet: the node's agent, takes orders from the API server.",
    "kube-proxy: sets network rules so Services reach the right pods.",
    "Container runtime (containerd): actually runs the containers.",
  ],
  commands: ["kubectl get nodes -o wide", `kubectl describe node ${name}`],
});

export const NODE_COMPONENTS_AREA: ZoneData = {
  variant: "node-components",
  title: "Node components",
  summary:
    "The Kubernetes software installed on every worker. It's not your app — it's what lets the node take orders and run pods.",
  points: [
    "kubelet — systemd service, talks to the API server.",
    "kube-proxy — DaemonSet pod, writes Service rules.",
    "containerd — systemd service, runs the containers.",
  ],
};

export const PODS_AREA: ZoneData = {
  variant: "pods",
  title: "Pods",
  summary:
    "Your workloads. Each pod gets its own IP from this node's pod range, and its containers listen on their own ports inside it.",
  points: [
    "Pod IP + container port = where traffic goes (e.g. 10.244.1.2:80).",
    "The scheduler decided these pods run on this node; kubelet started them.",
  ],
  commands: ["kubectl get pods -o wide   # IP and NODE columns"],
};

export const KUBECTL: ComponentData = {
  kind: "client",
  title: "kubectl",
  subtitle: "you / CI / REST client",
  summary:
    "The tool you type commands into. It turns your command into a REST request and sends it to the API server. It never talks to etcd or nodes directly.",
  points: [
    "Reads ~/.kube/config to know which cluster and which user.",
    "Every action (get, apply, delete) is just an HTTPS call to kube-apiserver.",
    "Imperative = tell it what to DO (kubectl run / create / scale / set image). Fast for the exam.",
    "Declarative = describe what you WANT in YAML, then kubectl apply -f. Re-apply after edits.",
    "kubectl explain <resource>.<field> shows the docs for any field — works offline in the exam.",
  ],
  commands: [
    "kubectl run nginx --image=nginx",
    "kubectl create deployment nginx --image=nginx --replicas=3",
    "kubectl run nginx --image=nginx --dry-run=client -o yaml",
    "kubectl apply -f app.yaml          # declarative",
    "kubectl explain pod.spec.containers.ports",
  ],
  examTrap: "Use --dry-run=client -o yaml to generate YAML fast instead of writing it from scratch.",
};

export const API_SERVER: ComponentData = {
  kind: "apiserver",
  title: "kube-apiserver",
  subtitle: "front door of the cluster",
  port: ":6443",
  summary:
    "The front door. Every request goes through it, and it is the ONLY part that talks to etcd. Everyone else (scheduler, controllers, kubelet) watches it for changes.",
  points: [
    "1. Authentication — who are you?",
    "2. Authorization — are you allowed to do this?",
    "3. Admission control — is this request OK (rules, defaults)?",
    "4. Saves the new state to etcd, then replies to the client.",
    "5. Tells its watchers about the change.",
  ],
  commands: [
    "kubectl get pods -n kube-system | grep apiserver",
    "cat /etc/kubernetes/manifests/kube-apiserver.yaml",
  ],
  examTrap: "Only kube-apiserver talks to etcd. If the API server is down, kubectl stops working — but running pods keep running.",
};

export const ETCD: ComponentData = {
  kind: "etcd",
  title: "etcd",
  subtitle: "key-value store",
  port: ":2379",
  summary:
    "The cluster's memory. A key-value database that stores everything: pods, deployments, secrets, nodes. Lose etcd = lose the cluster.",
  points: [
    "Data lives under keys like /registry/pods/default/nginx.",
    "Uses the Raft algorithm so several etcd copies agree on the data.",
    ":2379 for clients (API server), :2380 for etcd-to-etcd (peers).",
  ],
  commands: [
    "export ETCDCTL_API=3",
    "etcdctl snapshot save /tmp/etcd-backup.db \\",
    ...etcdFlags,
    "",
    "etcdctl snapshot restore /tmp/etcd-backup.db \\",
    "  --data-dir=/var/lib/etcd-restored",
  ],
  examTrap:
    "After restore, edit /etc/kubernetes/manifests/etcd.yaml so the data volume points to the NEW --data-dir. Always pass the 3 TLS flags.",
};

export const SCHEDULER: ComponentData = {
  kind: "scheduler",
  title: "kube-scheduler",
  subtitle: "picks a node for each pod",
  port: ":10259",
  summary:
    "The matchmaker. It watches for pods with no node, picks the best node and writes that choice back. It does NOT start the pod — kubelet does.",
  points: [
    "Filter: drop nodes that can't fit the pod (CPU, memory, taints).",
    "Score: rank the rest (affinity, spread, free resources).",
    "Bind: set pod.spec.nodeName through the API server.",
  ],
  commands: ["kubectl get pods -n kube-system | grep scheduler"],
  examTrap: "If the scheduler is down, new pods stay Pending. Fix: set nodeName yourself, or repair its static pod manifest.",
};

export const CONTROLLER_MANAGER: ComponentData = {
  kind: "controller",
  title: "kube-controller-manager",
  subtitle: "keeps actual = desired",
  port: ":10257",
  summary:
    "The fixer. Runs many control loops. Each loop compares what you asked for with what really exists, and fixes the difference.",
  points: [
    "Deployment controller → creates ReplicaSets.",
    "ReplicaSet controller → keeps the right number of pods.",
    "Node controller → marks nodes NotReady when they stop reporting.",
    "Endpoint, Namespace, ServiceAccount controllers, and more.",
  ],
  commands: ["kubectl get pods -n kube-system | grep controller-manager"],
  examTrap: "Deleted a pod and it came back? That's the ReplicaSet controller doing its job. Delete the Deployment instead.",
};

export const CLOUD_CONTROLLER: ComponentData = {
  kind: "cloud",
  title: "cloud-controller-mgr",
  subtitle: "only on cloud clusters",
  optional: true,
  summary:
    "The bridge to a cloud provider (AWS, Azure, GCP). Creates cloud load balancers and reads node info from the cloud. Not present on kubeadm or lab clusters.",
  points: [
    "Service type LoadBalancer → asks the cloud for a real load balancer.",
    "Node lifecycle → removes nodes whose cloud VM was deleted.",
  ],
};

export const KUBELET: ComponentData = {
  kind: "kubelet",
  title: "kubelet",
  subtitle: "node agent",
  port: ":10250",
  summary:
    "The captain of the node. Watches the API server for pods assigned to its node, tells the runtime to start them, and reports their status back.",
  points: [
    "Pulls images and starts containers through the runtime (CRI).",
    "Runs health checks (probes) and restarts failed containers.",
    "Starts static pods from /etc/kubernetes/manifests.",
    "API server calls kubelet on :10250 for kubectl logs / exec.",
  ],
  commands: ["systemctl status kubelet", "journalctl -u kubelet -f"],
  examTrap: "kubelet is NOT a pod — it is a systemd service. kubeadm does not install it for you; you install it on every node.",
};

export const KUBE_PROXY: ComponentData = {
  kind: "proxy",
  title: "kube-proxy",
  subtitle: "Service → pod rules",
  summary:
    "The traffic cop. Watches Services and their pod endpoints, then writes iptables (or IPVS) rules on the node so traffic to a Service IP reaches a real pod.",
  points: [
    "Runs on every node as a DaemonSet.",
    "Does not carry traffic itself — it only writes the rules.",
    "Modes: iptables (default), IPVS.",
  ],
  commands: ["kubectl get ds kube-proxy -n kube-system", "iptables -t nat -L | grep <service-name>"],
  examTrap: "kube-proxy handles Service IPs. Pod-to-pod networking is done by the CNI plugin, not kube-proxy.",
};

export const CONTAINERD: ComponentData = {
  kind: "runtime",
  title: "containerd",
  subtitle: "container runtime (CRI)",
  summary:
    "The engine that actually runs containers. kubelet tells it what to run through the CRI socket. Lighter than Docker, and the default today.",
  points: [
    "Pulls images, creates and stops containers.",
    "Socket: /run/containerd/containerd.sock",
    "Debug it with crictl (not docker).",
  ],
  commands: ["crictl ps", "crictl pods", "crictl images"],
  examTrap: "Kubernetes removed dockershim in v1.24. On exam nodes use crictl, not docker.",
};

export function pod(name: string, ip: string, containers: ContainerSpec[]): ComponentData {
  const [first, second] = containers;
  const multi = containers.length > 1;
  return {
    kind: "pod",
    title: name,
    subtitle: multi ? `Pod · ${containers.length} containers` : "Pod · 1 container",
    ip,
    containers,
    summary:
      "The smallest thing Kubernetes runs. One or more containers that share the same IP, network and storage. The pod has the IP; each container listens on its own port.",
    points: [
      `Reach a container at podIP:containerPort, e.g. ${ip}:${first.port}.`,
      ...(multi
        ? [
            `Both containers share ONE IP (${ip}), so they talk over localhost: ${first.name} → localhost:${second.port}.`,
            "Two containers in one pod can't use the same port.",
          ]
        : []),
      "The pod IP comes from the CNI plugin, from this node's pod range.",
      "Pods are temporary — a new pod gets a NEW IP. That's why we put a Service in front.",
    ],
    commands: [
      `kubectl get pod ${name} -o wide          # shows the pod IP`,
      multi ? `kubectl logs ${name} -c ${second.name}` : `kubectl logs ${name}`,
      `kubectl exec -it ${name} -- sh`,
      `kubectl port-forward ${name} 8080:${first.port}`,
    ],
    examTrap: multi
      ? "With more than one container, add -c <container> to kubectl logs / exec, or you get the first container only."
      : "You can't change most fields of a running pod. Export with -o yaml, delete, then re-create.",
  };
}
