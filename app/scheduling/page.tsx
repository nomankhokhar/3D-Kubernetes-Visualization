import type { Metadata } from "next";
import { AppHeader } from "@/components/layout/AppHeader";
import { FlowCanvas } from "@/components/flow/FlowCanvas";
import { schedulingEdges, schedulingNodes, schedulingSections } from "@/data/scheduling/cluster";
import { SCHEDULING_WALKTHROUGHS } from "@/data/scheduling/walkthroughs";

export const metadata: Metadata = {
  title: "Scheduling",
  description:
    "How kube-scheduler places pods: queue, filter, score, bind; taints and tolerations, nodeSelector, node affinity, requests and limits, LimitRange, ResourceQuota, DaemonSets, static pods, priority and preemption, a second scheduler and admission controllers.",
};

export default function SchedulingPage() {
  return (
    <main className="fill">
      <AppHeader section="2 · Scheduling" />
      <FlowCanvas
        title="Scheduling"
        subtitle="How a pod gets a node. Each node shows its labels, taints and free CPU; each pod shows what the scheduler reads. Play a story below."
        initialNodes={schedulingNodes}
        edges={schedulingEdges}
        sections={schedulingSections}
        walkthroughs={SCHEDULING_WALKTHROUGHS}
        workloadAreas={["cp-pods", "w1-pods", "w2-pods", "w3-pods"]}
      />
    </main>
  );
}
