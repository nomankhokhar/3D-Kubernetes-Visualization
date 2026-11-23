"use client";

import { useEffect } from "react";
import { useReactFlow } from "@xyflow/react";
import type { Walkthrough } from "@/lib/types";
import styles from "./WalkthroughPlayer.module.css";

const STEP_MS = 6500;

type Props = {
  walkthrough: Walkthrough;
  /** Current step, or null when not playing. */
  step: number | null;
  playing: boolean;
  onStep: (step: number | null) => void;
  onPlaying: (playing: boolean) => void;
};

/**
 * "▶ Request flow" button. While on, shows the current step, zooms to its parts and
 * moves on by itself (pause / back / next / close). Must render inside <ReactFlow>.
 */
export function WalkthroughPlayer({ walkthrough, step, playing, onStep, onPlaying }: Props) {
  const { fitView } = useReactFlow();
  const total = walkthrough.steps.length;
  const current = step === null ? null : walkthrough.steps[step];

  // Zoom to the parts of each step.
  useEffect(() => {
    if (!current) return;
    // Keep the step's parts clear of the legend (left), controls (right) and this player (bottom).
    fitView({
      nodes: (current.zoom ?? current.nodes).map((id) => ({ id })),
      // Extra room on top for the speech bubbles above the cards.
      padding: { top: "190px", right: "120px", bottom: "260px", left: "280px" },
      maxZoom: 1.3,
      duration: 700,
    });
  }, [current, fitView]);

  // Move on by itself while playing; stop at the last step.
  useEffect(() => {
    if (step === null || !playing) return;
    const t = setTimeout(() => {
      if (step + 1 < total) onStep(step + 1);
      else onPlaying(false);
    }, STEP_MS);
    return () => clearTimeout(t);
  }, [step, playing, total, onStep, onPlaying]);

  if (step === null || !current) {
    return (
      <button
        type="button"
        className={styles.start}
        onClick={() => {
          onStep(0);
          onPlaying(true);
        }}
      >
        ▶ {walkthrough.title}
      </button>
    );
  }

  return (
    <div className={styles.player} role="region" aria-label={walkthrough.title}>
      <p className={styles.command}>$ {walkthrough.command}</p>
      <div className={styles.progress}>
        {walkthrough.steps.map((s, i) => (
          <button
            key={s.title}
            type="button"
            className={`${styles.dot} ${i <= step ? styles.done : ""}`}
            onClick={() => onStep(i)}
            aria-label={s.title}
          />
        ))}
      </div>
      <h3 className={styles.title}>{current.title}</h3>
      <p className={styles.text}>{current.text}</p>
      <div className={styles.buttons}>
        <button type="button" onClick={() => onStep(Math.max(0, step - 1))} disabled={step === 0}>
          ◀ Back
        </button>
        <button type="button" onClick={() => onPlaying(!playing)}>
          {playing ? "❚❚ Pause" : "▶ Play"}
        </button>
        <button
          type="button"
          onClick={() => onStep(Math.min(total - 1, step + 1))}
          disabled={step === total - 1}
        >
          Next ▶
        </button>
        <button
          type="button"
          className={styles.close}
          onClick={() => {
            onStep(null);
            onPlaying(false);
          }}
        >
          ✕ Close
        </button>
      </div>
    </div>
  );
}
