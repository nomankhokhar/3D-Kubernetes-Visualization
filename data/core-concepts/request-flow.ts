import type { Walkthrough, WalkthroughStep } from "@/lib/types";

/**
 * "Request flow" from the notes (Kube-apiserver → Request Flow), played on the cluster diagram
 * for `kubectl create deployment web`, from scratch:
 *
 *   kubectl → apiserver → etcd → (watch) controller → ReplicaSet → pods → (watch) scheduler
 *   → binding → (watch) kubelet → containerd → Running → endpoints → kube-proxy rules
 *
 * The web Deployment, ReplicaSets and pods are hidden at the start; each step `creates` what it
 * makes. Moving dots show which way each message goes (`reverse` = from the API server out).
 * The cluster starts empty (other apps hidden); only web-svc already exists, in frontend.
 * Ids match data/core-concepts/cluster-architecture.ts.
 */

const WEB_PODS = ["pod-web-x2k4p", "pod-web-r5t7w", "pod-web-m8q1z"];
const allPods = (status: string) => Object.fromEntries(WEB_PODS.map((p) => [p, status]));

const steps: WalkthroughStep[] = [
  {
    title: "kubectl sends the request",
    text: "Nothing for 'web' exists yet. kubectl reads ~/.kube/config, turns your command into a REST call and sends it over HTTPS to kube-apiserver on :6443.",
    nodes: ["kubectl", "apiserver"],
    edges: ["kubectl->apiserver"],
    callouts: {
      kubectl: [
        "POST /apis/apps/v1/namespaces/frontend/deployments",
        "{ name: web, replicas: 3, image: nginx:1.27 }",
      ],
    },
  },
  {
    title: "API server checks it",
    text: "Three gates, in order. Any 'no' stops the request here and kubectl gets an error.",
    nodes: ["apiserver"],
    edges: [],
    callouts: {
      apiserver: [
        "1. Authentication  ✓ user: kubernetes-admin",
        "2. Authorization   ✓ RBAC: can create deployments",
        "3. Admission       ✓ defaults added (strategy, …)",
      ],
    },
  },
  {
    title: "Stored in etcd",
    text: "The API server writes the Deployment into etcd. It is now real — but only as a record. Only the API server ever talks to etcd.",
    nodes: ["apiserver", "etcd"],
    edges: ["apiserver->etcd"],
    creates: ["w1-pods-ns-frontend-deploy", "w2-pods-ns-frontend-deploy"],
    callouts: {
      etcd: ["PUT /registry/deployments/frontend/web", "replicas: 3 · ReplicaSets: none yet"],
    },
  },
  {
    title: "kubectl gets its answer",
    text: "As soon as the record is saved, kubectl is done. Nothing is running yet — everything after this happens in the background, driven by watches.",
    nodes: ["kubectl", "apiserver"],
    edges: ["kubectl->apiserver"],
    reverse: ["kubectl->apiserver"],
    callouts: { kubectl: ["deployment.apps/web created"] },
  },
  {
    title: "Watch event → controller-manager",
    text: "The controller-manager keeps a watch open on the API server. It gets an event the moment the Deployment appears.",
    nodes: ["controller", "apiserver"],
    edges: ["controller->apiserver"],
    reverse: ["controller->apiserver"],
    callouts: {
      controller: [
        "event: ADDED Deployment frontend/web",
        "Deployment controller: wants 1 ReplicaSet, has 0",
      ],
    },
  },
  {
    title: "Controller creates the ReplicaSet",
    text: "The Deployment controller asks the API server to create ReplicaSet web-7d9f8c (name = deployment + template hash). The API server stores it in etcd.",
    nodes: ["controller", "apiserver", "etcd", "w1-pods-ns-frontend", "w2-pods-ns-frontend"],
    zoom: ["controller", "apiserver", "etcd"], // the new ReplicaSet box also appears on the nodes
    edges: ["controller->apiserver", "apiserver->etcd"],
    creates: ["w1-pods-ns-frontend-rs", "w2-pods-ns-frontend-rs"],
    callouts: {
      controller: ["POST ReplicaSet web-7d9f8c (replicas: 3)"],
      etcd: ["PUT /registry/replicasets/frontend/web-7d9f8c"],
    },
  },
  {
    title: "ReplicaSet controller creates 3 pods",
    text: "Another loop in the same controller-manager sees the new ReplicaSet: it wants 3 pods and has 0, so it creates 3 pod records. They have NO node yet — so they're not on any machine (Pending).",
    nodes: ["controller", "apiserver", "etcd"],
    edges: ["controller->apiserver", "apiserver->etcd"],
    callouts: {
      controller: ["event: ADDED ReplicaSet web-7d9f8c", "wants 3 pods, has 0 → create 3"],
      etcd: [
        "PUT /registry/pods/frontend/web-7d9f8c-x2k4p",
        "PUT /registry/pods/frontend/web-7d9f8c-r5t7w",
        "PUT /registry/pods/frontend/web-7d9f8c-m8q1z",
        'nodeName: ""  (not scheduled)',
      ],
    },
  },
  {
    title: "Watch event → scheduler",
    text: "The scheduler watches for pods with an empty nodeName. For each one it filters out nodes that can't run it, then scores the rest.",
    nodes: ["scheduler", "apiserver"],
    edges: ["scheduler->apiserver"],
    reverse: ["scheduler->apiserver"],
    callouts: {
      scheduler: [
        'event: 3 pods with nodeName: ""',
        "Filter: node01 ✓  node02 ✓  (CPU, memory, taints)",
        "Score:  spread pods across nodes",
      ],
    },
  },
  {
    title: "Scheduler binds pods to nodes",
    text: "The scheduler sends a Binding for each pod, and the API server saves nodeName in etcd. Now each pod belongs to a node — still Pending, nothing runs yet. The scheduler does NOT start pods.",
    nodes: ["scheduler", "apiserver", "etcd", ...WEB_PODS],
    zoom: ["scheduler", "apiserver", "etcd"],
    edges: ["scheduler->apiserver", "apiserver->etcd"],
    creates: WEB_PODS,
    status: allPods("Pending"),
    callouts: {
      scheduler: ["Binding x2k4p → node01", "Binding r5t7w → node01", "Binding m8q1z → node02"],
    },
  },
  {
    title: "Watch event → kubelet on each node",
    text: "Each node's kubelet watches for pods with ITS name in nodeName. node01's kubelet gets 2 (zoomed in here); node02's kubelet gets 1 and does the same.",
    nodes: ["apiserver", "w1-kubelet", "w2-kubelet", ...WEB_PODS],
    zoom: ["w1-kubelet", "w1-runtime", "pod-web-x2k4p", "pod-web-r5t7w"],
    edges: ["w1-kubelet->apiserver", "w2-kubelet->apiserver"],
    reverse: ["w1-kubelet->apiserver", "w2-kubelet->apiserver"],
    callouts: {
      "w1-kubelet": ["event: pods bound to node01", "x2k4p, r5t7w → start them"],
      "w2-kubelet": ["event: pod bound to node02", "m8q1z → start it"],
    },
  },
  {
    title: "containerd pulls images and starts containers",
    text: "kubelet tells containerd over the CRI socket what to run. containerd pulls the images, creates the pod's shared network (it gets its IP from the CNI plugin) and starts both containers. Same on node02.",
    nodes: ["w1-kubelet", "w1-runtime", "w2-kubelet", "w2-runtime", ...WEB_PODS],
    zoom: ["w1-kubelet", "w1-runtime", "pod-web-x2k4p", "pod-web-r5t7w"],
    edges: [
      "w1-kubelet->w1-runtime",
      "w1-runtime->pod-web-x2k4p",
      "w1-runtime->pod-web-r5t7w",
      "w2-kubelet->w2-runtime",
      "w2-runtime->pod-web-m8q1z",
    ],
    callouts: {
      "w1-kubelet": [
        "CRI → containerd: pull nginx:1.27, node:18-alpine",
        "start nginx-proxy :8080 + app :3000",
      ],
      "pod-web-x2k4p": ["IP 10.244.1.2 from the CNI plugin"],
      "pod-web-r5t7w": ["IP 10.244.1.4 from the CNI plugin"],
      "w2-kubelet": ["same on node02 → m8q1z gets 10.244.2.2"],
    },
  },
  {
    title: "kubelet reports Running",
    text: "Containers are up and probes pass, so each kubelet reports the pod status back to the API server, which saves it in etcd. kubectl get pods now shows Running.",
    nodes: ["apiserver", "etcd", "w1-kubelet", "w2-kubelet", ...WEB_PODS],
    zoom: ["w1-kubelet", "w1-runtime", "pod-web-x2k4p", "pod-web-r5t7w"],
    edges: ["w1-kubelet->apiserver", "w2-kubelet->apiserver", "apiserver->etcd"],
    status: allPods("Running"),
    callouts: {
      "w1-kubelet": ["status: x2k4p Running · r5t7w Running"],
      "w2-kubelet": ["status: m8q1z Running"],
      etcd: ["PUT /registry/pods/... phase: Running"],
    },
  },
  {
    title: "Service endpoints + kube-proxy rules",
    text: "The pods are ready and match web-svc's selector app=web, so their IPs join its endpoints. kube-proxy on every node watches that and writes iptables rules — now traffic to 10.96.12.5:80 reaches the pods on :8080.",
    nodes: [
      "w1-proxy",
      "w2-proxy",
      "apiserver",
      "w1-pods-ns-frontend-svc",
      "w2-pods-ns-frontend-svc",
      ...WEB_PODS,
    ],
    zoom: ["w1-proxy", "pod-web-x2k4p", "pod-web-r5t7w", "w1-pods-ns-frontend-svc"],
    edges: [
      "w1-proxy->apiserver",
      "w2-proxy->apiserver",
      "w1-pods-ns-frontend-svc->pod-web-x2k4p",
      "w1-pods-ns-frontend-svc->pod-web-r5t7w",
      "w2-pods-ns-frontend-svc->pod-web-m8q1z",
    ],
    reverse: ["w1-proxy->apiserver", "w2-proxy->apiserver"],
    status: allPods("Running"),
    callouts: {
      "w1-pods-ns-frontend-svc": ["endpoints: 10.244.1.2, 10.244.1.4, 10.244.2.2 (:8080)"],
      "w1-proxy": ["event: endpoints changed", "iptables: 10.96.12.5:80 → 3 pods :8080"],
      "w2-proxy": ["same rules on node02"],
    },
  },
];

export const CREATE_DEPLOYMENT_FLOW: Walkthrough = {
  title: "Request flow",
  command: "kubectl create deployment web --image=nginx:1.27 --replicas=3 -n frontend",
  // The cluster starts empty; only web-svc already exists (made earlier), so its endpoints fill in at the end.
  keep: ["w1-pods-ns-frontend-svc", "w2-pods-ns-frontend-svc"],
  steps: steps.map((s, i) => ({ ...s, title: `${i + 1} · ${s.title}` })),
};
