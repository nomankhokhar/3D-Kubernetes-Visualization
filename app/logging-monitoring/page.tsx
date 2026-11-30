import type { Metadata } from "next";
import { AppHeader } from "@/components/layout/AppHeader";
import { FlowCanvas } from "@/components/flow/FlowCanvas";
import { loggingEdges, loggingNodes, loggingSections } from "@/data/logging/cluster";
import { LOGGING_WALKTHROUGHS } from "@/data/logging/walkthroughs";

export const metadata: Metadata = {
  title: "Logging & Monitoring",
  description:
    "How kubectl top and kubectl logs work: cAdvisor in the kubelet, metrics-server and the metrics.k8s.io APIService; container stdout → /var/log/pods → kubelet → API server; crictl, journalctl, sidecars and Fluent Bit.",
};

export default function LoggingMonitoringPage() {
  return (
    <main className="fill">
      <AppHeader section="3 · Logging & Monitoring" />
      <FlowCanvas
        title="Logging & Monitoring"
        subtitle="Metrics: kubelet (cAdvisor) → metrics-server → kubectl top. Logs: container stdout → a file on the node → kubelet → kubectl logs. Play a story below."
        initialNodes={loggingNodes}
        edges={loggingEdges}
        sections={loggingSections}
        walkthroughs={LOGGING_WALKTHROUGHS}
        workloadAreas={["w1-pods", "w2-pods"]}
      />
    </main>
  );
}
