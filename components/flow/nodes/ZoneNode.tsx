import { memo, type CSSProperties } from "react";
import type { NodeProps } from "@xyflow/react";
import { ZONE_THEME } from "@/lib/theme";
import type { ZoneNodeType } from "@/lib/types";
import styles from "./ZoneNode.module.css";

/** A labelled box around components, e.g. a Control Plane or a Worker Node machine. */
export const ZoneNode = memo(function ZoneNode({ data, selected }: NodeProps<ZoneNodeType>) {
  const { color, compact } = ZONE_THEME[data.variant];
  const className = [styles.zone, compact && styles.compact, selected && styles.selected]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      className={className}
      style={{ "--accent": color } as CSSProperties}
    >
      <header className={styles.header}>
        <span className={styles.title}>{data.title}</span>
        {data.subtitle && <span className={styles.subtitle}>{data.subtitle}</span>}
      </header>
    </div>
  );
});
