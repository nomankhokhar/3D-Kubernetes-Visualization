"use client";

import { useEffect, type CSSProperties, type ReactNode } from "react";
import type { Details } from "@/lib/details";
import styles from "./DetailsModal.module.css";

type Props = { details: Details; onClose: () => void };

/** Modal that explains the clicked part or arrow in simple words. Esc / ✕ / click outside closes it. */
export function DetailsModal({ details, onClose }: Props) {
  const { accent, eyebrow, title, port, summary, points, commands, examTrap } = details;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className={styles.backdrop} onClick={onClose}>
      <div
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ "--accent": accent } as CSSProperties}
        onClick={(e) => e.stopPropagation()}
      >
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
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <h3 className={styles.sectionTitle}>{title}</h3>
      {children}
    </section>
  );
}
