import type { Walkthrough, WalkthroughStep as Step } from "@/lib/types";
import { EX, EXAMPLE_BOXES, LOKI_EX, idsOf, type ExampleName } from "./examples";

/*
 * One animation per topic of 3.Logging-Monitoring.MD. Each starts on an EMPTY cluster (only the
 * machines and their software) and builds its own example objects ("ex-…"). The main diagram's
 * pods are never used.
 */

type M = "cp" | "w1" | "w2";
const logsCard = (w: M) => (w === "cp" ? "cp-logs" : `ex-${w}-logs`);

/** Line ids (`source->target`). */
const E = {
  send: "kubectl->apiserver",
  save: "apiserver->etcd",
  agg: "apiserver->apiservice",
  hpa: "controller->apiserver",
  manifests: "cp-manifests->cp-kubelet",
  logs: (w: M) => `apiserver->${w}-kubelet`,
  reads: (w: M) => `${w}-kubelet->${logsCard(w)}`,
  writes: (w: M) => `${w}-runtime->${logsCard(w)}`,
  cri: (w: M) => `${w}-kubelet->${w}-runtime`,
  journal: (w: M) => `${w}-kubelet->${w}-journal`,
  scrape: (w: M) => `${EX.metricsServer.id}->${w}-kubelet`,
  proxy: `apiservice->${EX.metricsServer.id}`,
  tail: (w: "w1" | "w2") => `${EX.fluentBit[w].id}->ex-${w}-logs`,
  ship: (w: "w1" | "w2") => `${EX.fluentBit[w].id}->${LOKI_EX.id}`,
};

const INTROS: Record<ExampleName, { goal: string; example: string }> = {
  metrics: {
    goal: "See where kubectl top gets its numbers: install Metrics Server, watch it collect CPU and memory from every kubelet, then find the busiest node and pod.",
    example:
      "Customers say the shop is slow. Which pod is eating the CPU right now? kubectl top answers — but only once Metrics Server is installed.",
  },
  logs: {
    goal: "Follow one log line from the app to your screen: container stdout → a file on node01 → kubelet → API server → kubectl logs.",
    example:
      "Course lab: user USER5 says they can't log in. The web app prints every login, so its logs tell you why.",
  },
  multi: {
    goal: "See why a pod with two containers needs -c, how to find the container names, and how to read all containers at once.",
    example:
      "Course lab: a customer can't buy an item. Pod webapp-2 runs the web app AND its database — which container's log has the answer?",
  },
  crash: {
    goal: "Watch a pod crash and restart, see why plain kubectl logs often shows nothing, and get the real error with --previous.",
    example:
      "After a deploy, the shop's api pod keeps restarting (CrashLoopBackOff). Its database password is wrong — but where does that error show up?",
  },
  apidown: {
    goal: "Read logs when kubectl itself is broken: the API server crashed, so go to the node and ask containerd (crictl) and systemd (journalctl).",
    example:
      "Exam favourite: someone edited kube-apiserver.yaml and made a typo. Every kubectl command fails. Find the error and fix it.",
  },
  sidecar: {
    goal: "See why kubectl logs is empty when an app writes its log to a file, and fix it with a sidecar container that prints the file to stdout.",
    example:
      "An old app only writes /var/log/app.log inside its container. You can't change the app — but you can add a container next to it.",
  },
  fluent: {
    goal: "Keep logs after a pod is gone: run Fluent Bit on every node (a DaemonSet), let it read the log files, and send them to Loki.",
    example:
      "Last night checkout printed 'payment failed', then its pod was replaced. kubectl logs has nothing now, but the team needs those lines.",
  },
};

/** Main-diagram cards that have a fresh twin (or no place) in the animations. */
const SWAPPED = ["w1-logs", "w2-logs", "loki", "prometheus", "apiservice"];
const FRESH_ONLY = ["ex-w1-logs", "ex-w2-logs"];

/** An animation: its examples, a fresh empty cluster, an intro, numbered steps. */
function story(
  title: string,
  command: string,
  example: ExampleName,
  steps: Step[],
  more: { keep?: string[]; only?: string[]; shows?: string[] } = {},
): Walkthrough {
  return {
    title,
    command,
    intro: INTROS[example],
    only: [...FRESH_ONLY, ...idsOf(EXAMPLE_BOXES[example]), ...(more.only ?? [])],
    hides: SWAPPED.filter((id) => !more.shows?.includes(id)),
    keep: more.keep,
    steps: steps.map((s, i) => ({ ...s, title: `${i + 1} · ${s.title}` })),
  };
}

/* ======================= 1. Metrics Server + kubectl top ======================= */

const MS = EX.metricsServer.id;
const WEB = EX.shopWeb.id;
const DB = EX.shopDb.id;

const METRICS = story(
  "Metrics Server & kubectl top",
  "kubectl top pods --sort-by=cpu",
  "metrics",
  [
    {
      title: "No Metrics Server yet",
      text: "The shop runs on node01 and node02. kubectl top asks the API server for the metrics.k8s.io API — but nothing serves it yet.",
      nodes: ["kubectl", "apiserver", WEB, DB],
      zoom: ["kubectl", "apiserver"],
      edges: [E.send],
      status: { [WEB]: "Running", [DB]: "Running" },
      callouts: {
        kubectl: ["$ kubectl top pods", "error: Metrics API not available"],
        apiserver: ["/apis/metrics.k8s.io → nobody serves it"],
      },
    },
    {
      title: "Install it: one kubectl apply",
      text: "The manifest makes a ServiceAccount + RBAC, a Deployment and a Service in kube-system, and an APIService: a signpost saying 'metrics.k8s.io → the metrics-server Service'.",
      nodes: ["kubectl", "apiserver", "etcd", "apiservice"],
      edges: [E.send, E.save, E.agg],
      creates: ["apiservice"],
      callouts: {
        kubectl: [
          "$ URL=https://github.com/kubernetes-sigs/metrics-server",
          "$ kubectl apply -f $URL/releases/latest/download/components.yaml",
          "serviceaccount/metrics-server created",
          "service/metrics-server created",
          "deployment.apps/metrics-server created",
          "apiservice.apiregistration.k8s.io/v1beta1.metrics.k8s.io created",
        ],
        apiservice: ["/apis/metrics.k8s.io", "  → Service kube-system/metrics-server"],
      },
    },
    {
      title: "metrics-server starts on node01",
      text: "A normal Deployment with 1 replica. The scheduler puts it on a worker (the controlplane has a taint). Give it about a minute: the first numbers need one scrape.",
      nodes: [MS, "w1-kubelet"],
      zoom: ["ex-ms-deploy", "w1-kubelet"],
      edges: [],
      creates: ["ex-metrics-ks"],
      status: { [MS]: "Running" },
      callouts: {
        [MS]: [
          "$ kubectl get deploy metrics-server -n kube-system",
          "NAME             READY   UP-TO-DATE   AVAILABLE",
          "metrics-server   1/1     1            1",
        ],
      },
    },
    {
      title: "It scrapes every kubelet",
      text: "Every 15 seconds metrics-server asks each kubelet on :10250. The kubelet's built-in cAdvisor has measured every container. Only the LATEST numbers are kept, in memory.",
      nodes: [MS, "w1-kubelet", "w2-kubelet", "cp-kubelet"],
      zoom: [MS, "w1-kubelet", "w2-kubelet"],
      edges: [E.scrape("w1"), E.scrape("w2"), E.scrape("cp")],
      callouts: {
        [MS]: [
          "every 15s, for each node:",
          "GET https://<node>:10250/metrics/resource",
          "→ keeps the latest numbers in RAM",
        ],
        "w1-kubelet": ["cAdvisor:", "  shop-web   cpu 820m   memory 210Mi"],
        "w2-kubelet": ["cAdvisor:", "  shop-db    cpu 120m   memory 610Mi"],
      },
    },
    {
      title: "kubectl top nodes",
      text: "kubectl → API server → APIService → metrics-server. It answers from memory, straight away.",
      nodes: ["kubectl", "apiserver", "apiservice", MS],
      zoom: ["kubectl", "apiserver", "apiservice"],
      edges: [E.send, E.agg, E.proxy],
      callouts: {
        kubectl: [
          "$ kubectl top nodes",
          "NAME           CPU(cores)   CPU%   MEMORY(bytes)   MEMORY%",
          "controlplane   190m         9%     1180Mi          30%",
          "node01         960m         24%    2240Mi          28%",
          "node02         240m         12%    1450Mi          37%",
        ],
        apiservice: ["GET /apis/metrics.k8s.io/v1beta1/nodes", "  → proxied to metrics-server"],
      },
    },
    {
      title: "Find the busiest pod",
      text: "--sort-by=cpu (or memory) puts the biggest first. -A for every namespace, --containers for one line per container.",
      nodes: ["kubectl", "apiserver", WEB],
      zoom: ["kubectl", "apiserver"],
      edges: [E.send, E.agg, E.proxy],
      callouts: {
        kubectl: [
          "$ kubectl top pods --sort-by=cpu",
          "NAME       CPU(cores)   MEMORY(bytes)",
          "shop-web   820m         210Mi",
          "shop-db    120m         610Mi",
        ],
      },
    },
    {
      title: "Usage is not requests",
      text: "top shows what a pod USES now. The scheduler only looks at REQUESTS (kubectl describe node → Allocated resources). And there's no history: for 'yesterday at 3 am' you need Prometheus.",
      nodes: [WEB],
      zoom: [WEB, "w1-kubelet"],
      edges: [],
      callouts: {
        [WEB]: [
          "resources:",
          "  requests:",
          "    cpu: 250m      # reserved by the scheduler",
          "# kubectl top: 820m  # what it uses right now",
        ],
      },
    },
    {
      title: "The HPA reads the same numbers",
      text: "The HorizontalPodAutoscaler controller (in controller-manager) reads metrics.k8s.io every 15 s. Without metrics-server its targets show <unknown> and it never scales.",
      nodes: ["controller", "apiserver", "apiservice", MS],
      zoom: ["controller", "apiserver", "apiservice"],
      edges: [E.hpa, E.agg, E.proxy],
      callouts: {
        controller: ["HPA shop-web: cpu 328% of request", "  target 80% → add replicas"],
        kubectl: ["$ kubectl autoscale deployment shop-web \\", "    --cpu-percent=80 --min=2 --max=5"],
      },
    },
    {
      title: "Exam task: save the answer",
      text: "Typical task: 'write the name of the pod using the most CPU to a file'. --no-headers drops the title line, head -1 keeps the top one.",
      nodes: ["kubectl", "apiserver"],
      edges: [E.send],
      callouts: {
        kubectl: [
          "$ kubectl top pods --sort-by=cpu --no-headers \\",
          "    | head -1 | awk '{print $1}' > /opt/top-pod.txt",
          "$ cat /opt/top-pod.txt",
          "shop-web",
        ],
      },
    },
  ],
  { keep: ["ex-metrics-w1", "ex-metrics-w2"], shows: ["apiservice"] },
);

/* ======================= 2. kubectl logs, end to end ======================= */

const W1 = EX.webapp1.id;
const USER5 = [
  "[10:02:15] WARN  USER5 Failed to Login as the account",
  "           is locked due to MANY FAILED ATTEMPTS",
];

const LOGS = story("kubectl logs, end to end", "kubectl logs webapp-1 | grep -i fail", "logs", [
  {
    title: "The app prints to stdout",
    text: "An app in a container should print its log to stdout / stderr, not to a file. It knows nothing about Kubernetes.",
    nodes: [W1],
    zoom: [W1, "w1-runtime"],
    edges: [],
    creates: ["ex-logs-ns"],
    status: { [W1]: "Running" },
    callouts: { [W1]: ["[10:02:11] INFO  USER1 logged in", ...USER5] },
  },
  {
    title: "containerd saves it on node01",
    text: "Each line goes into a file on node01's disk: one folder per pod, one per container, one file per container start. /var/log/containers has a short link to each file.",
    nodes: ["w1-runtime", "ex-w1-logs", W1],
    zoom: ["w1-runtime", "ex-w1-logs"],
    edges: [E.writes("w1")],
    callouts: {
      "ex-w1-logs": [
        "/var/log/pods/",
        "  default_webapp-1_7f3c…/",
        "    simple-webapp/",
        "      0.log",
        "# a line in 0.log:",
        "2026-11-27T10:02:15Z stdout F WARN USER5 …",
      ],
    },
  },
  {
    title: "You ask for the logs",
    text: "kubectl only ever talks to the API server.",
    nodes: ["kubectl", "apiserver"],
    edges: [E.send],
    callouts: { kubectl: ["$ kubectl logs webapp-1"] },
  },
  {
    title: "The API server calls node01's kubelet",
    text: "It looks up the pod's node and calls that kubelet on port 10250. If that kubelet is down, kubectl logs fails.",
    nodes: ["apiserver", "w1-kubelet"],
    edges: [E.logs("w1")],
    callouts: {
      apiserver: [
        "webapp-1 runs on node01 →",
        "GET https://node01:10250/containerLogs/",
        "    default/webapp-1/simple-webapp",
      ],
    },
  },
  {
    title: "The kubelet reads the file",
    text: "The kubelet opens the container's current log file and streams it back.",
    nodes: ["w1-kubelet", "ex-w1-logs"],
    edges: [E.reads("w1")],
    callouts: { "w1-kubelet": ["open …/simple-webapp/0.log", "→ stream it to the API server"] },
  },
  {
    title: "Back in your terminal",
    text: "The lines travel back the same way. Pipe them into grep to find what you need.",
    nodes: ["kubectl", "apiserver", "w1-kubelet"],
    zoom: ["kubectl", "apiserver"],
    edges: [E.logs("w1"), E.send],
    reverse: [E.logs("w1"), E.send],
    callouts: { kubectl: ["$ kubectl logs webapp-1 | grep -i fail", ...USER5] },
  },
  {
    title: "Handy options",
    text: "-f keeps the stream open (Ctrl+C to stop). The rest cut the output down.",
    nodes: ["kubectl", "apiserver"],
    edges: [E.send],
    callouts: {
      kubectl: [
        "$ kubectl logs -f webapp-1          # follow live",
        "$ kubectl logs webapp-1 --tail=20   # last 20 lines",
        "$ kubectl logs webapp-1 --since=1h  # last hour",
        "$ kubectl logs webapp-1 --timestamps",
        "$ kubectl logs -l app=web           # by label",
      ],
    },
  },
  {
    title: "Pod deleted → logs gone",
    text: "Kubernetes keeps no logs after a pod is deleted: its folder on the node is deleted too. To keep logs, ship them away (see the Fluent Bit animation).",
    nodes: ["kubectl", "apiserver", W1, "ex-w1-logs"],
    zoom: ["kubectl", "apiserver"],
    edges: [E.send],
    status: { [W1]: "Terminating" },
    removes: ["ex-logs-ns"],
    callouts: {
      kubectl: [
        "$ kubectl delete pod webapp-1",
        "$ kubectl logs webapp-1",
        'Error from server (NotFound): pods "webapp-1" not found',
      ],
    },
  },
]);

/* ======================= 3. A pod with two containers ======================= */

const W2 = EX.webapp2.id;
const viaNode02 = [E.send, E.logs("w2"), E.reads("w2")];

const MULTI = story("Two containers: -c", "kubectl logs webapp-2 -c simple-webapp", "multi", [
  {
    title: "Two containers, two log files",
    text: "webapp-2 runs the web app and its database. Each container gets its own folder and file on node02.",
    nodes: [W2, "w2-runtime", "ex-w2-logs"],
    zoom: [W2, "ex-w2-logs"],
    edges: [E.writes("w2")],
    creates: ["ex-multi-ns"],
    status: { [W2]: "Running" },
    callouts: {
      "ex-w2-logs": ["/var/log/pods/default_webapp-2_…/", "  simple-webapp/0.log", "  db/0.log"],
    },
  },
  {
    title: "kubectl logs without -c",
    text: "kubectl picks the FIRST container and prints a note (older versions stop with an error). Easy to read the wrong container!",
    nodes: ["kubectl", "apiserver", "w2-kubelet"],
    zoom: ["kubectl", "apiserver"],
    edges: viaNode02,
    callouts: {
      kubectl: [
        "$ kubectl logs webapp-2",
        'Defaulted container "simple-webapp" out of:',
        "  simple-webapp, db",
      ],
    },
  },
  {
    title: "Find the container names",
    text: "jsonpath prints just the names. kubectl describe pod lists them too, under Containers:.",
    nodes: ["kubectl", "apiserver"],
    edges: [E.send],
    callouts: {
      kubectl: [
        "$ kubectl get pod webapp-2 \\",
        "    -o jsonpath='{.spec.containers[*].name}'",
        "simple-webapp db",
      ],
    },
  },
  {
    title: "Read one container: -c",
    text: "-c picks the container, so the kubelet reads only that container's file.",
    nodes: ["kubectl", "apiserver", "w2-kubelet", "ex-w2-logs"],
    zoom: ["kubectl", "apiserver"],
    edges: viaNode02,
    callouts: {
      kubectl: [
        "$ kubectl logs webapp-2 -c simple-webapp | grep -i warn",
        "WARNING: USER30 Order failed as the item",
        "         is OUT OF STOCK.",
        "# the kubelet read only simple-webapp/0.log",
      ],
    },
  },
  {
    title: "All containers at once",
    text: "--all-containers reads every file; --prefix tags each line with its container.",
    nodes: ["kubectl", "apiserver", "w2-kubelet", "ex-w2-logs"],
    zoom: ["kubectl", "apiserver"],
    edges: viaNode02,
    callouts: {
      kubectl: [
        "$ kubectl logs webapp-2 --all-containers --prefix",
        "[pod/webapp-2/simple-webapp] USER30 Order failed …",
        "[pod/webapp-2/db] mysqld: ready for connections.",
      ],
    },
  },
  {
    title: "Same rule for exec",
    text: "Exam trap: logs AND exec need -c in a multi-container pod. Sidecars count as containers too.",
    nodes: ["kubectl", W2],
    zoom: ["kubectl", "apiserver"],
    edges: [E.send],
    callouts: { kubectl: ["$ kubectl exec -it webapp-2 -c db -- sh"] },
  },
]);

/* ======================= 4. CrashLoopBackOff + --previous ======================= */

const API = EX.api.id;
const CRASH_LINES = ["FATAL: password authentication failed", '       for user "shop"'];

const CRASH = story("CrashLoopBackOff: --previous", "kubectl logs api --previous", "crash", [
  {
    title: "api starts",
    text: "The kubelet asks containerd to start the container. Its output goes to api/0.log.",
    nodes: [API, "w2-kubelet", "w2-runtime", "ex-w2-logs"],
    zoom: [API, "w2-kubelet", "ex-w2-logs"],
    edges: [E.cri("w2"), E.writes("w2")],
    creates: ["ex-crash-ns"],
    status: { [API]: "Running" },
    callouts: {
      [API]: ["starting api v2.1 …", "connecting to db:5432 …"],
      "ex-w2-logs": ["…/default_api_…/api/0.log"],
    },
  },
  {
    title: "It crashes",
    text: "The database password is wrong, so the app exits with code 1. The error is the last line of 0.log.",
    nodes: [API, "ex-w2-logs"],
    zoom: [API, "ex-w2-logs"],
    edges: [E.writes("w2")],
    status: { [API]: "Error" },
    callouts: { [API]: [...CRASH_LINES, "exit code 1"], "ex-w2-logs": ["api/0.log  ← the error is in here"] },
  },
  {
    title: "The kubelet restarts it",
    text: "restartPolicy: Always → the kubelet starts a NEW container. Its output goes to a NEW file, 1.log.",
    nodes: ["w2-kubelet", "w2-runtime", API, "ex-w2-logs"],
    zoom: ["w2-kubelet", API, "ex-w2-logs"],
    edges: [E.cri("w2"), E.writes("w2")],
    status: { [API]: "Running" },
    callouts: {
      "w2-kubelet": ["restartPolicy: Always", "→ start a new container (restart 1)"],
      "ex-w2-logs": ["api/0.log   # the crashed one", "api/1.log   # the new one"],
    },
  },
  {
    title: "…again and again: CrashLoopBackOff",
    text: "It keeps crashing. The kubelet waits longer each time: 10s, 20s, 40s … up to 5 minutes.",
    nodes: ["kubectl", "apiserver", API, "w2-kubelet"],
    zoom: ["kubectl", "apiserver"],
    edges: [E.send],
    status: { [API]: "CrashLoopBackOff" },
    callouts: {
      kubectl: [
        "$ kubectl get pod api",
        "NAME   READY   STATUS             RESTARTS",
        "api    0/1     CrashLoopBackOff   5 (40s ago)",
      ],
    },
  },
  {
    title: "kubectl logs shows the NEW container",
    text: "Plain kubectl logs reads the current container's file. It just started, so the error isn't there.",
    nodes: ["kubectl", "apiserver", "w2-kubelet", "ex-w2-logs"],
    zoom: ["kubectl", "apiserver"],
    edges: [E.send, E.logs("w2"), E.reads("w2")],
    callouts: {
      kubectl: [
        "$ kubectl logs api",
        "starting api v2.1 …",
        "connecting to db:5432 …",
        "# read from api/5.log (the current one)",
      ],
    },
  },
  {
    title: "--previous shows the crashed one",
    text: "--previous (-p) reads the file of the container BEFORE the last restart. That's where the real error is.",
    nodes: ["kubectl", "apiserver", "w2-kubelet", "ex-w2-logs"],
    zoom: ["kubectl", "apiserver"],
    edges: [E.send, E.logs("w2"), E.reads("w2")],
    callouts: {
      kubectl: ["$ kubectl logs api --previous", ...CRASH_LINES, "# read from api/4.log (the crashed one)"],
    },
  },
  {
    title: "describe confirms it",
    text: "Last State shows how the previous container ended. Exit code 1 = the app failed; 137 = killed (often OOMKilled).",
    nodes: ["kubectl", "apiserver"],
    edges: [E.send],
    callouts: {
      kubectl: [
        "$ kubectl describe pod api",
        "    State:          Waiting",
        "      Reason:       CrashLoopBackOff",
        "    Last State:     Terminated",
        "      Reason:       Error",
        "      Exit Code:    1",
        "    Restart Count:  5",
      ],
    },
  },
  {
    title: "Fix it, recreate the pod",
    text: "Most pod fields can't be edited. Fix the YAML and replace --force (delete + create). It stays Running now.",
    nodes: ["kubectl", "apiserver", API],
    zoom: ["kubectl", "apiserver"],
    edges: [E.send],
    status: { [API]: "Running" },
    callouts: {
      kubectl: [
        "# api.yaml: fix DB_PASSWORD",
        "$ kubectl replace --force -f api.yaml",
        "$ kubectl logs api",
        "connected to db ✓  listening on :8080",
      ],
    },
  },
]);

/* ======================= 5. The API server is down ======================= */

const APIDOWN = story("API server down: crictl & journalctl", "crictl logs <container-id>", "apidown", [
  {
    title: "A typo in the manifest",
    text: "The API server is a static pod: the kubelet runs it from /etc/kubernetes/manifests. Someone typed the wrong etcd port.",
    nodes: ["cp-manifests", "cp-kubelet"],
    edges: [E.manifests],
    callouts: {
      "cp-manifests": [
        "$ vi /etc/kubernetes/manifests/kube-apiserver.yaml",
        "    - --etcd-servers=https://127.0.0.1:2397",
        "#                   should be 2379 ↑",
      ],
      "cp-kubelet": ["file changed → restart kube-apiserver"],
    },
  },
  {
    title: "The API server crashes",
    text: "It can't reach etcd, so it exits. The kubelet restarts it; it exits again. Its output still goes to a log file on the controlplane.",
    nodes: ["apiserver", "cp-kubelet", "cp-runtime", "cp-logs"],
    zoom: ["apiserver", "cp-runtime", "cp-logs"],
    edges: [E.cri("cp"), E.writes("cp")],
    status: { apiserver: "Exited" },
    callouts: {
      apiserver: ["can't reach etcd at :2397", "→ exits, restarts, exits …"],
      "cp-logs": ["kube-apiserver/4.log  ← the error"],
    },
  },
  {
    title: "kubectl stops working",
    text: "Every kubectl command goes to the API server first — and it's down.",
    nodes: ["kubectl", "apiserver"],
    edges: [E.send],
    callouts: {
      kubectl: [
        "$ kubectl get pods",
        "The connection to the server 192.168.1.10:6443",
        "  was refused - did you specify the right host or port?",
      ],
    },
  },
  {
    title: "kubectl logs can't help",
    text: "kubectl logs also goes THROUGH the API server. Go around it: to the node itself.",
    nodes: ["kubectl", "apiserver"],
    edges: [E.send],
    callouts: {
      kubectl: [
        "$ kubectl logs -n kube-system kube-apiserver-controlplane",
        "The connection to the server … was refused",
      ],
    },
  },
  {
    title: "ssh to the node: crictl ps -a",
    text: "crictl talks to containerd directly — no API server needed. -a also lists containers that already exited.",
    nodes: ["cp-runtime", "cp-kubelet"],
    zoom: ["cp-runtime", "cp-kubelet"],
    edges: [],
    callouts: {
      "cp-runtime": [
        "$ ssh controlplane",
        "$ crictl ps -a | grep kube-apiserver",
        "CONTAINER      STATE    NAME             ATTEMPT",
        "3f9a1c2e7b10   Exited   kube-apiserver   4",
      ],
    },
  },
  {
    title: "crictl logs → the error",
    text: "crictl logs takes a CONTAINER id and reads the same log file kubectl logs would.",
    nodes: ["cp-runtime", "cp-logs"],
    zoom: ["cp-runtime", "cp-logs"],
    edges: [E.writes("cp")],
    reverse: [E.writes("cp")],
    callouts: {
      "cp-runtime": [
        "$ crictl logs 3f9a1c2e7b10",
        'W1127 … "Error while dialing"',
        '    err="dial tcp 127.0.0.1:2397:',
        '    connect: connection refused"',
      ],
    },
  },
  {
    title: "Or read the file directly",
    text: "The log files are plain files on the node — tail works too.",
    nodes: ["cp-logs"],
    zoom: ["cp-logs", "cp-runtime"],
    edges: [],
    callouts: {
      "cp-logs": [
        "$ ls /var/log/pods | grep apiserver",
        "kube-system_kube-apiserver-controlplane_9c1e…",
        "$ tail /var/log/pods/kube-system_kube-apiserver*/*/*.log",
      ],
    },
  },
  {
    title: "The kubelet's view: journalctl",
    text: "The kubelet is a systemd service, so its own logs are in the journal. Use this when the kubelet itself is the problem (node NotReady).",
    nodes: ["cp-kubelet", "cp-journal"],
    zoom: ["cp-kubelet", "cp-journal"],
    edges: [E.journal("cp")],
    callouts: {
      "cp-journal": [
        "$ journalctl -u kubelet --since '10 min ago'",
        '… "Back-off restarting failed container"',
        '    container="kube-apiserver"',
      ],
    },
  },
  {
    title: "Fix the typo → it comes back",
    text: "Save the file; the kubelet restarts the API server. Give it a minute, then kubectl works again.",
    nodes: ["cp-manifests", "cp-kubelet", "apiserver", "kubectl"],
    zoom: ["cp-manifests", "apiserver", "kubectl"],
    edges: [E.manifests, E.send],
    status: { apiserver: "Running" },
    callouts: {
      "cp-manifests": ["    - --etcd-servers=https://127.0.0.1:2379   # fixed"],
      kubectl: [
        "$ kubectl get nodes",
        "NAME           STATUS   ROLES           AGE",
        "controlplane   Ready    control-plane   12d",
        "node01         Ready    <none>          12d",
        "node02         Ready    <none>          12d",
      ],
    },
  },
]);

/* ======================= 6. Logs in a file → a sidecar ======================= */

const V1 = EX.legacyV1.id;
const V2 = EX.legacyV2.id;

const SIDECAR = story("Logs in a file: a sidecar", "kubectl logs legacy-app -c log-tailer", "sidecar", [
  {
    title: "The app writes to a file",
    text: "legacy-app writes its log to /var/log/app.log INSIDE its container. Nothing goes to stdout.",
    nodes: [V1],
    zoom: [V1, "w1-runtime"],
    edges: [],
    creates: ["ex-sidecar-v1"],
    status: { [V1]: "Running" },
    callouts: { [V1]: ["writes /var/log/app.log", "  (inside the container)", "prints nothing to stdout"] },
  },
  {
    title: "kubectl logs is empty",
    text: "kubectl logs only shows stdout / stderr — and this app prints nothing there.",
    nodes: ["kubectl", "apiserver", "w1-kubelet", "ex-w1-logs"],
    zoom: ["kubectl", "apiserver"],
    edges: [E.send, E.logs("w1"), E.reads("w1")],
    callouts: {
      kubectl: ["$ kubectl logs legacy-app", "(nothing)", "# …/default_legacy-app_…/app/0.log is 0 bytes"],
    },
  },
  {
    title: "Add a sidecar container",
    text: "A second container shares the folder (an emptyDir volume) and prints the file to ITS stdout.",
    nodes: ["kubectl", "apiserver"],
    edges: [E.send],
    callouts: {
      kubectl: [
        "# legacy-app.yaml",
        "spec:",
        "  volumes:",
        "  - name: logs",
        "    emptyDir: {}",
        "  containers:",
        "  - name: app",
        "    image: legacy/app",
        "    volumeMounts:",
        "    - name: logs",
        "      mountPath: /var/log",
        "  - name: log-tailer",
        "    image: busybox",
        "    command: [sh, -c, 'tail -n+1 -F /var/log/app.log']",
        "    volumeMounts:",
        "    - name: logs",
        "      mountPath: /var/log",
        "$ kubectl replace --force -f legacy-app.yaml",
      ],
    },
  },
  {
    title: "The pod is recreated",
    text: "You can't add a container to a running pod, so replace --force deletes it and creates it again.",
    nodes: [V1],
    zoom: [V1],
    edges: [],
    status: { [V1]: "Terminating" },
    removes: ["ex-sidecar-v1"],
    callouts: { [V1]: ["containers can't be added", "to a running pod → delete + create"] },
  },
  {
    title: "Two containers share the folder",
    text: "app writes the file; log-tailer reads the same file (emptyDir) and prints every line.",
    nodes: [V2],
    zoom: [V2, "w1-runtime"],
    edges: [],
    creates: ["ex-sidecar-v2"],
    status: { [V2]: "Running" },
    callouts: {
      [V2]: [
        "app        → writes /var/log/app.log",
        "log-tailer → tail -F the same file",
        "           → prints it to stdout",
      ],
    },
  },
  {
    title: "The sidecar's stdout is saved",
    text: "log-tailer's stdout goes into ITS log file on node01, like any container's.",
    nodes: ["w1-runtime", "ex-w1-logs", V2],
    zoom: ["w1-runtime", "ex-w1-logs"],
    edges: [E.writes("w1")],
    callouts: {
      "ex-w1-logs": [
        "…/default_legacy-app_…/",
        "  app/0.log          # still empty",
        "  log-tailer/0.log   # the log!",
      ],
    },
  },
  {
    title: "Read it with -c log-tailer",
    text: "Kubernetes 1.29+: put the sidecar in initContainers with restartPolicy: Always (a native sidecar) — it starts first and stops last.",
    nodes: ["kubectl", "apiserver", "w1-kubelet", "ex-w1-logs"],
    zoom: ["kubectl", "apiserver"],
    edges: [E.send, E.logs("w1"), E.reads("w1")],
    callouts: {
      kubectl: [
        "$ kubectl logs legacy-app -c log-tailer",
        "10:15:02 order 1042 shipped",
        "10:15:09 order 1043 shipped",
      ],
    },
  },
]);

/* ======================= 7. Fluent Bit → Loki ======================= */

const CHECKOUT = EX.checkout.id;
const FB1 = EX.fluentBit.w1.id;
const FB2 = EX.fluentBit.w2.id;
const PAYMENT = ["02:14 ERROR payment failed: card declined", "02:15 ERROR payment failed: timeout"];

const FLUENT = story(
  "Fluent Bit ships logs to Loki",
  "kubectl get ds fluent-bit -n logging",
  "fluent",
  [
    {
      title: "Logs live only on the node",
      text: "checkout's errors are in a file on node02. Delete or replace the pod and that folder is deleted.",
      nodes: [CHECKOUT, "w2-runtime", "ex-w2-logs"],
      zoom: [CHECKOUT, "ex-w2-logs"],
      edges: [E.writes("w2")],
      creates: ["ex-checkout-ns"],
      status: { [CHECKOUT]: "Running" },
      callouts: { [CHECKOUT]: PAYMENT, "ex-w2-logs": ["…/default_checkout_…/checkout/0.log"] },
    },
    {
      title: "Loki: a place that keeps logs",
      text: "A log store outside the cluster (or in its own namespace). It keeps lines for days and Grafana searches them.",
      nodes: [LOKI_EX.id],
      zoom: [LOKI_EX.id],
      edges: [],
      creates: [LOKI_EX.id],
      callouts: {
        [LOKI_EX.id]: ["https://loki.example.com", "keeps logs for 30 days", "search them in Grafana"],
      },
    },
    {
      title: "Fluent Bit as a DaemonSet",
      text: "One Fluent Bit pod per node. It mounts the NODE's /var/log folder with hostPath.",
      nodes: ["kubectl", "apiserver", "etcd"],
      edges: [E.send, E.save],
      callouts: {
        kubectl: [
          "# fluent-bit.yaml (the key parts)",
          "kind: DaemonSet              # one pod per node",
          "metadata:",
          "  name: fluent-bit",
          "  namespace: logging",
          "spec:",
          "  template:",
          "    spec:",
          "      containers:",
          "      - name: fluent-bit",
          "        image: fluent/fluent-bit:3",
          "        volumeMounts:",
          "        - name: varlog",
          "          mountPath: /var/log",
          "      volumes:",
          "      - name: varlog",
          "        hostPath:              # the NODE's folder",
          "          path: /var/log",
          "$ kubectl apply -f fluent-bit.yaml",
        ],
      },
    },
    {
      title: "One pod on each worker",
      text: "The controlplane gets none: it has a taint and Fluent Bit has no toleration (chapter 2). DESIRED = 2.",
      nodes: [FB1, FB2],
      zoom: ["ex-fb-ds-w1", "ex-fb-ds-w2"],
      edges: [],
      creates: ["ex-fluent-w1", "ex-fluent-w2"],
      status: { [FB1]: "Running", [FB2]: "Running" },
      callouts: {
        [FB1]: ["$ kubectl get ds -n logging", "NAME         DESIRED   READY", "fluent-bit   2         2"],
      },
    },
    {
      title: "It reads every log file",
      text: "Each Fluent Bit tails /var/log/containers/*.log on its node and adds the pod name, namespace and labels to each line.",
      nodes: [FB1, FB2, "ex-w1-logs", "ex-w2-logs"],
      zoom: [FB2, "ex-w2-logs"],
      edges: [E.tail("w1"), E.tail("w2")],
      callouts: { [FB2]: ["tail /var/log/containers/*.log", "+ pod, namespace, labels"] },
    },
    {
      title: "…and ships each line to Loki",
      text: "New lines go to Loki within seconds, from both nodes.",
      nodes: [FB1, FB2, LOKI_EX.id],
      zoom: [FB2, LOKI_EX.id],
      edges: [E.ship("w1"), E.ship("w2")],
      callouts: { [LOKI_EX.id]: ['{namespace="default", pod="checkout"}', `  ${PAYMENT[0]}`] },
    },
    {
      title: "The pod is gone…",
      text: "checkout is deleted (or replaced by a new version). Its folder on node02 goes with it.",
      nodes: ["kubectl", "apiserver", CHECKOUT],
      zoom: ["kubectl", "apiserver"],
      edges: [E.send],
      status: { [CHECKOUT]: "Terminating" },
      removes: ["ex-checkout-ns"],
      callouts: {
        kubectl: [
          "$ kubectl delete pod checkout",
          "$ kubectl logs checkout",
          'Error from server (NotFound): pods "checkout" not found',
        ],
      },
    },
    {
      title: "…but Loki still has its logs",
      text: "Search by namespace, pod or label, even for pods that no longer exist.",
      nodes: [LOKI_EX.id],
      zoom: [LOKI_EX.id, FB2],
      edges: [],
      callouts: {
        [LOKI_EX.id]: [
          "# Grafana → Explore → Loki",
          '{namespace="default", pod="checkout"} |= "payment failed"',
          ...PAYMENT,
        ],
      },
    },
  ],
  { only: [LOKI_EX.id] },
);

export const LOGGING_WALKTHROUGHS: Walkthrough[] = [METRICS, LOGS, MULTI, CRASH, APIDOWN, SIDECAR, FLUENT];
