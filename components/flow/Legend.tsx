import type { CSSProperties } from "react";
import { CONNECTION_THEME } from "@/lib/theme";
import type { ConnectionKind } from "@/lib/types";
import styles from "./Legend.module.css";

type Props = {
  title: string;
  subtitle?: string;
  /** Line kinds to explain (only the ones this diagram uses). */
  kinds: ConnectionKind[];
};

/** Title card + colour key for the arrow types. */
export function Legend({ title, subtitle, kinds }: Props) {
  return (
    <div className={styles.legend}>
      <h1 className={styles.title}>{title}</h1>
      {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
      <ul className={styles.items}>
        {kinds.map((kind) => {
          const { color, dashed, label } = CONNECTION_THEME[kind];
          return (
            <li key={kind} className={styles.item}>
              <span
                className={`${styles.line} ${dashed ? styles.dashed : ""}`}
                style={{ "--accent": color } as CSSProperties}
              />
              {label}
            </li>
          );
        })}
      </ul>
      <p className={styles.hint}>
        Hover to trace · Click for info
        <br />
        Hold <kbd className={styles.key}>Ctrl</kbd> / <kbd className={styles.key}>⌘</kbd> + drag to move a box
      </p>
    </div>
  );
}
