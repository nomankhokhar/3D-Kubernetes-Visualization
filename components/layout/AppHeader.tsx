import Link from "next/link";
import styles from "./AppHeader.module.css";

type Props = { section?: string };

export function AppHeader({ section }: Props) {
  return (
    <header className={styles.header}>
      <Link href="/" className={styles.brand}>
        <span className={styles.logo}>K8s</span>
        3D K8s Visualization
      </Link>
      {section && (
        <>
          <span className={styles.divider}>/</span>
          <span className={styles.section}>{section}</span>
        </>
      )}
    </header>
  );
}
