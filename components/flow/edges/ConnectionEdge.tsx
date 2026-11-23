import { memo, useRef, type CSSProperties } from "react";
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, type EdgeProps } from "@xyflow/react";
import { lanePath } from "@/lib/lane-path";
import { CONNECTION_THEME } from "@/lib/theme";
import type { ConnectionEdgeType } from "@/lib/types";
import { useDisplay } from "../display-context";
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
  const { lineLabels } = useDisplay();

  // Lanes are set in the data for the starting layout. When boxes are dragged, move the lane by
  // the average distance its two ends moved: drag a whole worker → the lane moves with it;
  // drag one card → the lane stays between the two cards.
  const start = useRef({ sourceX, sourceY, targetX, targetY });
  const shiftX = (sourceX - start.current.sourceX + (targetX - start.current.targetX)) / 2;
  const shiftY = (sourceY - start.current.sourceY + (targetY - start.current.targetY)) / 2;

  // A vertical lane keeps this line away from its neighbours. Our own path honours it in every
  // case; React Flow's smooth-step is used for lines without one.
  const laneX = data?.lane?.x === undefined ? undefined : data.lane.x + shiftX;
  const route = laneX !== undefined ? lanePath(sourceX, sourceY, targetX, targetY, laneX) : smoothStep();
  function smoothStep() {
    const [path, labelX, labelY] = getSmoothStepPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
      borderRadius: 14,
      centerY: data?.lane?.y === undefined ? undefined : data.lane.y + shiftY,
    });
    return { path, labelX, labelY };
  }
  const { path } = route;

  // Long lines: show the label just after the start, where lines are still apart.
  const atSource = data?.labelAt === "source";
  const labelX = atSource ? sourceX + (sourcePosition === "left" ? -48 : 48) : route.labelX;
  const labelY = atSource ? sourceY : route.labelY;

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
      {lineLabels && (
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
      )}
    </>
  );
});
