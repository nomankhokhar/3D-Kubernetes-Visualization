import type { CSSProperties } from "react";
import { Handle, Position } from "@xyflow/react";
import type { HandleSpec, Side } from "@/lib/types";
import styles from "./SideHandles.module.css";

const POSITION: Record<Side, Position> = {
  top: Position.Top,
  right: Position.Right,
  bottom: Position.Bottom,
  left: Position.Left,
};

/** Place the handle `at`% along its side (top/bottom → left offset, left/right → top offset). */
const placement = ({ side, at }: HandleSpec): CSSProperties =>
  side === "top" || side === "bottom" ? { left: `${at}%` } : { top: `${at}%` };

/** Connection points, one per line that touches this card, drawn as small dots. */
export function SideHandles({ handles = [] }: { handles?: HandleSpec[] }) {
  return (
    <>
      {handles.map((h) => (
        <Handle
          key={h.id}
          id={h.id}
          type={h.type}
          position={POSITION[h.side]}
          isConnectable={false}
          className={styles.handle}
          style={placement(h)}
        />
      ))}
    </>
  );
}
