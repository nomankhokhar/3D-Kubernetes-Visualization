import Link from "next/link";
import { AppHeader } from "@/components/layout/AppHeader";
import { MODULES } from "@/data/modules";
import styles from "./page.module.css";

export default function Home() {
  return (
    <main className="fill">
      <AppHeader />
      <section className={styles.page}>
        <h1 className={styles.heading}>Kubernetes, one picture at a time</h1>
        <p className={styles.lead}>Interactive diagrams for each CKA module. Hover to trace, click to learn.</p>

        <ul className={styles.grid}>
          {MODULES.map((m) => {
            const card = (
              <>
                <span className={styles.number}>{String(m.number).padStart(2, "0")}</span>
                <h2 className={styles.title}>{m.title}</h2>
                <p className={styles.description}>{m.description}</p>
                <span className={styles.status}>{m.href ? "Open →" : "Coming soon"}</span>
              </>
            );
            return (
              <li key={m.number}>
                {m.href ? (
                  <Link href={m.href} className={`${styles.card} ${styles.ready}`}>
                    {card}
                  </Link>
                ) : (
                  <div className={styles.card}>{card}</div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </main>
  );
}
