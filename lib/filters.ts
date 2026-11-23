import type { ConnectionEdgeType, FilterState, FlowNode, SectionFilter } from "./types";

export const SHOW_EVERYTHING: FilterState = {
  display: { containers: true, labels: true, facts: true, lineLabels: true },
  hiddenSections: [],
  hiddenKinds: [],
};

/** How many things are switched off (shown on the Filter button). */
export function countHidden(f: FilterState): number {
  return Object.values(f.display).filter((on) => !on).length + f.hiddenSections.length + f.hiddenKinds.length;
}

/**
 * Hides switched-off sections (with everything nested in them) and switched-off line kinds.
 * A line is also hidden when either end is hidden.
 */
export function applyFilters(
  nodes: FlowNode[],
  edges: ConnectionEdgeType[],
  filters: FilterState,
  sections: SectionFilter[],
) {
  const roots = new Set(
    sections.filter((s) => filters.hiddenSections.includes(s.id)).flatMap((s) => s.rootIds),
  );
  // Parents always come before children, so one pass finds every nested node.
  const hidden = new Set<string>();
  for (const n of nodes) {
    if (roots.has(n.id) || (n.parentId && hidden.has(n.parentId))) hidden.add(n.id);
  }
  const kinds = new Set(filters.hiddenKinds);

  return {
    nodes: hidden.size ? nodes.map((n) => (hidden.has(n.id) ? { ...n, hidden: true } : n)) : nodes,
    edges: edges.map(
      (e): ConnectionEdgeType => ({
        ...e,
        hidden:
          hidden.has(e.source) || hidden.has(e.target) || (e.data ? kinds.has(e.data.kind) : false),
      }),
    ),
  };
}
