import type { Metadata } from "next";
import { AppHeader } from "@/components/layout/AppHeader";
import { FlowCanvas } from "@/components/flow/FlowCanvas";
import { clusterEdges, clusterNodes, clusterSections } from "@/data/core-concepts/cluster-architecture";
import { CREATE_DEPLOYMENT_FLOW } from "@/data/core-concepts/request-flow";

export const metadata: Metadata = {
  title: "Core Concepts",
  description:
    "Kubernetes cluster architecture: control plane, worker nodes, namespaces, Deployments, ReplicaSets, Services (ClusterIP, NodePort, LoadBalancer, ExternalName) and pods — with every port and connection.",
};

export default function CoreConceptsPage() {
  return (
    <main className="fill">
      <AppHeader section="1 · Core Concepts" />
      <FlowCanvas
        title="Kubernetes Cluster"
        subtitle="Control plane, worker nodes, and the namespaces, Deployments, Services and pods inside them. Zoom in for detail."
        initialNodes={clusterNodes}
        edges={clusterEdges}
        sections={clusterSections}
        walkthroughs={[CREATE_DEPLOYMENT_FLOW]}
        workloadAreas={["cp-pods", "w1-pods", "w2-pods"]}
      />
    </main>
  );
}
