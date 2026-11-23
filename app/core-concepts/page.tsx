import type { Metadata } from "next";
import { AppHeader } from "@/components/layout/AppHeader";
import { FlowCanvas } from "@/components/flow/FlowCanvas";
import { clusterEdges, clusterNodes, clusterSections } from "@/data/core-concepts/cluster-architecture";

export const metadata: Metadata = { title: "Core Concepts · CKA Visualized" };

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
      />
    </main>
  );
}
