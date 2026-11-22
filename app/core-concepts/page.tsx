import type { Metadata } from "next";
import { AppHeader } from "@/components/layout/AppHeader";
import { FlowCanvas } from "@/components/flow/FlowCanvas";
import { clusterEdges, clusterNodes } from "@/data/core-concepts/cluster-architecture";

export const metadata: Metadata = { title: "Core Concepts · CKA Visualized" };

export default function CoreConceptsPage() {
  return (
    <main className="fill">
      <AppHeader section="1 · Core Concepts" />
      <FlowCanvas
        title="Cluster Architecture"
        subtitle="Control plane, worker nodes and how they talk"
        initialNodes={clusterNodes}
        edges={clusterEdges}
      />
    </main>
  );
}
