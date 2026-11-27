import { memo, type CSSProperties } from "react";
import type { NodeProps } from "@xyflow/react";
import { KIND_THEME } from "@/lib/theme";
import type { ComponentNodeType, ContainerSpec, Fact } from "@/lib/types";
import { useDisplay } from "../display-context";
import { SideHandles } from "./SideHandles";
import styles from "./ComponentNode.module.css";

/**
 * One card for any Kubernetes part. Colour + icon come from its `kind`.
 * Pods also show their IP (badge) and the containers inside them, each with its port.
 * Optional `facts` (key/value rows) and `labels` (chips) are drawn below.
 */
export const ComponentNode = memo(function ComponentNode({ data, selected }: NodeProps<ComponentNodeType>) {
  const show = useDisplay();
  const theme = KIND_THEME[data.kind];
  const containers = show.containers ? data.containers : undefined;
  const facts = show.facts ? data.facts : undefined;
  const labels = show.labels ? data.labels : undefined;
  const badge = data.ip ?? data.port;
  const className = [
    styles.card,
    (data.containers || data.facts) && styles.wide, // width stays the same when details are hidden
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
        {data.status && (
          <span className={`${styles.status} ${styles[`status${data.status}`] ?? ""}`}>● {data.status}</span>
        )}
      </div>

      {containers && containers.length > 0 && (
        <ul className={styles.containers}>
          {containers.map((c) => (
            <ContainerRow key={c.name} container={c} />
          ))}
        </ul>
      )}

      {facts && facts.length > 0 && (
        <dl className={styles.facts}>
          {facts.map((f, i) => (
            <FactRow key={i} fact={f} />
          ))}
        </dl>
      )}

      {labels && labels.length > 0 && (
        <ul className={styles.labels}>
          {labels.map((l) => (
            <li key={l} className={styles.label}>
              {l}
            </li>
          ))}
        </ul>
      )}

      {data.callout && data.callout.length > 0 && (
        <div className={styles.callout} role="status">
          {data.callout.map((line, i) => (
            <p
              key={`${i}-${line}`}
              className={
                line.startsWith("$ ")
                  ? styles.cmd
                  : line.trimStart().startsWith("# ")
                    ? styles.comment
                    : undefined
              }
            >
              {line}
            </p>
          ))}
        </div>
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
      {container.port !== undefined && <span className={styles.containerPort}>:{container.port}</span>}
    </li>
  );
}

function FactRow({ fact }: { fact: Fact }) {
  return (
    <div className={styles.fact}>
      <dt className={styles.factKey}>{fact.key}</dt>
      <dd className={styles.factValue}>{fact.value}</dd>
    </div>
  );
}
