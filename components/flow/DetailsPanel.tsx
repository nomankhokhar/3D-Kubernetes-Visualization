import type { CSSProperties } from "react";
import type { Details } from "@/lib/details";
import styles from "./DetailsPanel.module.css";

type Props = { details: Details; onClose: () => void };

/** Side panel that explains the clicked part or arrow in simple words. */
export function DetailsPanel({ details, onClose }: Props) {
  const { accent, eyebrow, title, port, summary, points, commands, examTrap } = details;

  return (
    <aside className={styles.panel} style={{ "--accent": accent } as CSSProperties}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>{eyebrow}</p>
          <h2 className={styles.title}>{title}</h2>
          {port && <span className={styles.port}>{port}</span>}
        </div>
        <button className={styles.close} onClick={onClose} aria-label="Close details">
          ×
        </button>
      </header>

      <p className={styles.summary}>{summary}</p>

      {points && points.length > 0 && (
        <Section title="What it does">
          <ul className={styles.list}>
            {points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </Section>
      )}

      {commands && commands.length > 0 && (
        <Section title="Commands">
          <pre className={styles.code}>{commands.join("\n")}</pre>
        </Section>
      )}

      {examTrap && (
        <Section title="Exam trap">
          <p className={styles.trap}>{examTrap}</p>
        </Section>
      )}
    </aside>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className={styles.section}>
      <h3 className={styles.sectionTitle}>{title}</h3>
      {children}
    </section>
  );
}
