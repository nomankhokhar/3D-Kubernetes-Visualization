/** The course modules. Add `href` when a module's visual is ready. */
export type CourseModule = { number: number; title: string; description: string; href?: string };

export const MODULES: CourseModule[] = [
  {
    number: 1,
    title: "Core Concepts",
    description:
      "Macro: control plane + worker nodes. Micro: namespaces, Deployments, ReplicaSets, pods and Services.",
    href: "/core-concepts",
  },
  {
    number: 2,
    title: "Scheduling",
    description:
      "Queue → Filter → Score → Bind. Taints, affinity, resources, quotas, DaemonSets, static pods, priority.",
    href: "/scheduling",
  },
  {
    number: 3,
    title: "Logging & Monitoring",
    description:
      "kubectl top via metrics-server; kubectl logs from the node's log files; crictl, journalctl, Fluent Bit.",
    href: "/logging-monitoring",
  },
  { number: 4, title: "Application Lifecycle", description: "Rollouts, ConfigMaps, Secrets, autoscaling." },
  { number: 5, title: "Cluster Maintenance", description: "Drain, upgrades, etcd backup & restore." },
  { number: 6, title: "Security", description: "TLS, kubeconfig, RBAC, network policies." },
  { number: 7, title: "Storage", description: "Volumes, PV, PVC, StorageClasses." },
  { number: 8, title: "Networking", description: "CNI, Services, DNS, Ingress, Gateway API." },
];
