import { memo, type CSSProperties } from "react";
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, type EdgeProps } from "@xyflow/react";
import { CONNECTION_THEME } from "@/lib/theme";
import type { ConnectionEdgeType } from "@/lib/types";
import styles from "./ConnectionEdge.module.css";

/** An arrow coloured by connection kind, with a small label (protocol / port) in the middle. */
export const ConnectionEdge = memo(function ConnectionEdge({
  id,
  sourceX,
  sourceY,
  sourcePosition,
  targetX,
  targetY,
  targetPosition,
  markerStart,
  markerEnd,
  selected,
  data,
}: EdgeProps<ConnectionEdgeType>) {
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 14,
    // A fixed lane keeps this line's middle segment away from its neighbours.
    centerX: data?.lane?.x,
    centerY: data?.lane?.y,
  });

  if (!data) return <BaseEdge id={id} path={path} markerStart={markerStart} markerEnd={markerEnd} />;

  const theme = CONNECTION_THEME[data.kind];
  const opacity = data.emphasis === "dim" ? 0.12 : 1;
  const strong = selected || data.emphasis === "focus";

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerStart={markerStart}
        markerEnd={markerEnd}
        interactionWidth={24}
        style={{
          stroke: theme.color,
          strokeWidth: strong ? 2.6 : 1.6,
          strokeDasharray: theme.dashed ? "6 5" : undefined,
          opacity,
          transition: "opacity 0.2s",
        }}
      />
      <EdgeLabelRenderer>
        <div
          className={`${styles.label} ${strong ? styles.strong : ""}`}
          style={
            {
              "--accent": theme.color,
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              opacity,
            } as CSSProperties
          }
        >
          {data.label}
        </div>
      </EdgeLabelRenderer>
    </>
  );
});
