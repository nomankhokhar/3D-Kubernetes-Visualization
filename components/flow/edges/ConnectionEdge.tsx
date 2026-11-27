import { memo, useRef, type CSSProperties } from "react";
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, type EdgeProps } from "@xyflow/react";
import { lanePath, viaPath } from "@/lib/lane-path";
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
  const via = data?.via?.map((p) => ({ x: p.x + shiftX, y: p.y + shiftY }));
  const route = via
    ? viaPath([{ x: sourceX, y: sourceY }, ...via, { x: targetX, y: targetY }])
    : laneX !== undefined
      ? lanePath(sourceX, sourceY, targetX, targetY, laneX)
      : smoothStep();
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

  // Crowded lines: show the label near one end, where lines are still apart.
  const nearEnd = (x: number, y: number, side: string) => ({ x: x + (side === "left" ? -48 : 48), y });
  const label =
    data?.labelAt === "source"
      ? nearEnd(sourceX, sourceY, sourcePosition)
      : data?.labelAt === "target"
        ? nearEnd(targetX, targetY, targetPosition)
        : { x: route.labelX, y: route.labelY };
  const labelX = label.x;
  const labelY = label.y;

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
      {data.packet && (
        // A dot travelling along the line, showing which way the message goes.
        <circle r={7} fill={theme.color} className={styles.packet}>
          <animateMotion
            dur="1.4s"
            repeatCount="indefinite"
            path={path}
            keyPoints={data.packet === "reverse" ? "1;0" : "0;1"}
            keyTimes="0;1"
            calcMode="linear"
          />
        </circle>
      )}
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
