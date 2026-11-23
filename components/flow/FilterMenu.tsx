"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { countHidden, SHOW_EVERYTHING } from "@/lib/filters";
import { CONNECTION_THEME } from "@/lib/theme";
import type { ConnectionKind, DisplayOptions, FilterState, SectionFilter } from "@/lib/types";
import styles from "./FilterMenu.module.css";

type Props = {
  value: FilterState;
  onChange: (next: FilterState) => void;
  sections: SectionFilter[];
  /** Line kinds this diagram uses. */
  kinds: ConnectionKind[];
};

const DISPLAY_ITEMS: { key: keyof DisplayOptions; label: string; hint: string }[] = [
  { key: "containers", label: "Containers", hint: "inside pods, with ports" },
  { key: "labels", label: "Labels", hint: "app=web … on pods" },
  { key: "facts", label: "Service details", hint: "type, port, targetPort, nodePort" },
  { key: "lineLabels", label: "Line labels", hint: "ports / protocols on lines" },
];

/** "Filter ▾" button with checkboxes: choose what the cluster map shows. */
export function FilterMenu({ value, onChange, sections, kinds }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const hiddenCount = countHidden(value);

  // Close when clicking anywhere outside the menu, or on Escape.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggleIn = <T,>(list: T[], item: T) =>
    list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

  return (
    <div className={styles.menu} ref={root}>
      <button
        type="button"
        className={`${styles.trigger} ${open ? styles.open : ""}`}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <svg viewBox="0 0 24 24" className={styles.funnel} aria-hidden>
          <path d="M3 5h18l-7 8v6l-4-2v-4z" />
        </svg>
        Filter
        {hiddenCount > 0 && <span className={styles.count}>{hiddenCount} hidden</span>}
        <span className={styles.caret}>▾</span>
      </button>

      {open && (
        <div className={styles.popover}>
          <Group title="Show on cards">
            {DISPLAY_ITEMS.map((item) => (
              <Check
                key={item.key}
                label={item.label}
                hint={item.hint}
                checked={value.display[item.key]}
                onChange={() =>
                  onChange({ ...value, display: { ...value.display, [item.key]: !value.display[item.key] } })
                }
              />
            ))}
          </Group>

          {sections.length > 0 && (
            <Group title="Parts of the cluster">
              {sections.map((s) => (
                <Check
                  key={s.id}
                  label={s.label}
                  checked={!value.hiddenSections.includes(s.id)}
                  onChange={() => onChange({ ...value, hiddenSections: toggleIn(value.hiddenSections, s.id) })}
                />
              ))}
            </Group>
          )}

          <Group title="Lines">
            {kinds.map((kind) => {
              const theme = CONNECTION_THEME[kind];
              return (
                <Check
                  key={kind}
                  label={theme.label}
                  swatch={{ color: theme.color, dashed: theme.dashed }}
                  checked={!value.hiddenKinds.includes(kind)}
                  onChange={() => onChange({ ...value, hiddenKinds: toggleIn(value.hiddenKinds, kind) })}
                />
              );
            })}
          </Group>

          <button
            type="button"
            className={styles.reset}
            disabled={hiddenCount === 0}
            onClick={() => onChange(SHOW_EVERYTHING)}
          >
            Show everything
          </button>
        </div>
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className={styles.group}>
      <legend className={styles.groupTitle}>{title}</legend>
      {children}
    </fieldset>
  );
}

type CheckProps = {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: () => void;
  swatch?: { color: string; dashed: boolean };
};

function Check({ label, hint, checked, onChange, swatch }: CheckProps) {
  return (
    <label className={styles.check}>
      <input type="checkbox" checked={checked} onChange={onChange} />
      {swatch && (
        <span
          className={`${styles.swatch} ${swatch.dashed ? styles.dashed : ""}`}
          style={{ "--accent": swatch.color } as CSSProperties}
        />
      )}
      <span className={styles.checkText}>
        {label}
        {hint && <span className={styles.hint}>{hint}</span>}
      </span>
    </label>
  );
}
