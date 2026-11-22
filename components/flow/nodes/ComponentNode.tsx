import { memo, type CSSProperties } from "react";
import type { NodeProps } from "@xyflow/react";
import { KIND_THEME } from "@/lib/theme";
import type { ComponentNodeType, ContainerSpec } from "@/lib/types";
import { SideHandles } from "./SideHandles";
import styles from "./ComponentNode.module.css";

/**
 * One card for any Kubernetes part. Colour + icon come from its `kind`.
 * Pods also show their IP (badge) and the containers inside them, each with its port.
 */
export const ComponentNode = memo(function ComponentNode({
  data,
  selected,
}: NodeProps<ComponentNodeType>) {
  const theme = KIND_THEME[data.kind];
  const badge = data.ip ?? data.port;
  const className = [
    styles.card,
    data.containers && styles.withContainers,
    data.optional && styles.optional,
    selected && styles.selected,
    data.emphasis && styles[data.emphasis],
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={className} style={{ "--accent": theme.color } as CSSProperties}>
      <SideHandles handles={data.handles} />

      <div className={styles.head}>
        <span className={styles.icon}>{theme.icon}</span>
        <span className={styles.text}>
          <span className={styles.title}>{data.title}</span>
          {data.subtitle && <span className={styles.subtitle}>{data.subtitle}</span>}
        </span>
      </div>

      {data.containers && data.containers.length > 0 && (
        <ul className={styles.containers}>
          {data.containers.map((c) => (
            <ContainerRow key={c.name} container={c} />
          ))}
        </ul>
      )}

      {badge && (
        <span className={`${styles.badge} ${data.ip ? styles.ipBadge : ""}`}>
          {data.ip && <span className={styles.badgeKey}>IP</span>}
          {badge}
        </span>
      )}
    </div>
  );
});

function ContainerRow({ container }: { container: ContainerSpec }) {
  return (
    <li className={styles.container}>
      <span className={styles.containerText}>
        <span className={styles.containerName}>{container.name}</span>
        <span className={styles.containerImage}>{container.image}</span>
      </span>
      <span className={styles.containerPort}>:{container.port}</span>
    </li>
  );
}
