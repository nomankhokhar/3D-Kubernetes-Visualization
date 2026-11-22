import { CONNECTION_THEME, KIND_THEME, ZONE_THEME } from "./theme";
import type { ConnectionEdgeType, FlowNode, LearningNotes, Selection } from "./types";

/** Everything the details panel needs, whatever was clicked (part, zone or arrow). */
export type Details = LearningNotes & {
  accent: string;
  eyebrow: string;
  title: string;
  port?: string;
};

export function getDetails(
  selection: Selection | null,
  nodes: FlowNode[],
  edges: ConnectionEdgeType[],
): Details | null {
  if (!selection) return null;

  if (selection.type === "node") {
    const node = nodes.find((n) => n.id === selection.id);
    if (!node) return null;
    if (node.type === "zone") {
      const zoneTheme = ZONE_THEME[node.data.variant];
      return { ...node.data, accent: zoneTheme.color, eyebrow: zoneTheme.label };
    }
    const theme = KIND_THEME[node.data.kind];
    return { ...node.data, accent: theme.color, eyebrow: theme.label };
  }

  const edge = edges.find((e) => e.id === selection.id);
  if (!edge?.data) return null;
  const titleOf = (id: string) => nodes.find((n) => n.id === id)?.data.title ?? id;
  const theme = CONNECTION_THEME[edge.data.kind];
  return {
    accent: theme.color,
    eyebrow: `Connection · ${theme.label}`,
    title: `${titleOf(edge.source)} → ${titleOf(edge.target)}`,
    port: edge.data.label,
    summary: edge.data.description,
  };
}
