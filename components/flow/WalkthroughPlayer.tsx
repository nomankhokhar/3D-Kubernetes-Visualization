"use client";

import { useEffect } from "react";
import {
  getViewportForBounds,
  useOptionsStore,
  useReactFlow,
  useViewportStore,
  type Rect,
} from "@xyflow/react";
import type { Walkthrough } from "@/lib/types";
import styles from "./WalkthroughPlayer.module.css";

const STEP_MS = 6500;

// Speech-bubble size in flow units (see .callout in ComponentNode.module.css: 12px mono, 1.45 line height,
// 3px gap, 8px/11px padding, 18px above the card).
const BUBBLE_LINE = 12 * 1.45 + 3;
const BUBBLE_CHAR = 7.3;
const BUBBLE_PAD = 24;
const BUBBLE_GAP = 18;

const union = (a: Rect, b: Rect): Rect => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
};

type Props = {
  walkthroughs: Walkthrough[];
  /** Which walkthrough is chosen. */
  walkIndex: number;
  onWalkIndex: (i: number) => void;
  /** Current step, -1 for the intro card, or null when not playing. */
  step: number | null;
  playing: boolean;
  onStep: (step: number | null) => void;
  onPlaying: (playing: boolean) => void;
};

/**
 * "▶ Request flow" button. While on, shows the current step, zooms to its parts and
 * moves on by itself (pause / back / next / close). Must render inside <ReactFlow>.
 */
export function WalkthroughPlayer({
  walkthroughs,
  walkIndex,
  onWalkIndex,
  step,
  playing,
  onStep,
  onPlaying,
}: Props) {
  const { fitView, getNodesBounds, getInternalNode, setViewport } = useReactFlow();
  const width = useViewportStore((s) => s.width);
  const height = useViewportStore((s) => s.height);
  const minZoom = useOptionsStore((s) => s.minZoom);
  const walkthrough = walkthroughs[walkIndex];
  const total = walkthrough.steps.length;
  const current = step === null ? null : walkthrough.steps[step];
  const intro = step === -1;

  // Zoom to the parts of each step (the intro shows the whole, empty cluster).
  useEffect(() => {
    if (intro) {
      fitView({ padding: { top: "60px", right: "120px", bottom: "420px", left: "280px" }, duration: 700 });
      return;
    }
    if (!current || !width || !height) return;
    const ids = current.zoom ?? current.nodes;
    const callouts = Object.entries(current.callouts ?? {});
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const zoom = () => {
      // Cards made by this step are measured a moment after they appear: wait for them (max ~0.5s).
      const unmeasured = [...ids, ...callouts.map(([id]) => id)].some(
        (id) => getInternalNode(id) && !getInternalNode(id)?.measured.width,
      );
      if (unmeasured && tries++ < 10) {
        timer = setTimeout(zoom, 50);
        return;
      }
      // The step's cards, plus the speech bubbles above them (a YAML bubble can be tall).
      let box = getNodesBounds(ids);
      for (const [id, lines] of callouts) {
        const node = getInternalNode(id);
        if (!node) continue;
        const { x, y } = node.internals.positionAbsolute;
        const inside = x < box.x + box.width && x + (node.measured.width ?? 0) > box.x;
        if (!inside || y > box.y + box.height) continue;
        const h = lines.length * BUBBLE_LINE + BUBBLE_PAD;
        const w = Math.max(...lines.map((l) => l.length)) * BUBBLE_CHAR + BUBBLE_PAD;
        box = union(box, { x: x - 4, y: y - BUBBLE_GAP - h, width: w, height: h });
      }
      // Keep it clear of the legend (left), controls (right) and this player (bottom).
      const padding = { top: "50px", right: "120px", bottom: "260px", left: "280px" } as const;
      setViewport(getViewportForBounds(box, width, height, minZoom, 1.3, padding), { duration: 700 });
    };
    zoom();
    return () => clearTimeout(timer);
  }, [current, intro, fitView, getNodesBounds, getInternalNode, setViewport, width, height, minZoom]);

  // Move on by itself while playing; stop at the last step.
  useEffect(() => {
    if (step === null || intro || !playing) return;
    const t = setTimeout(() => {
      if (step + 1 < total) onStep(step + 1);
      else onPlaying(false);
    }, STEP_MS);
    return () => clearTimeout(t);
  }, [step, intro, playing, total, onStep, onPlaying]);

  const close = () => {
    onStep(null);
    onPlaying(false);
  };

  // Before step 1: say exactly what this animation will do.
  if (intro && walkthrough.intro) {
    return (
      <div className={`${styles.player} ${styles.introCard}`} role="region" aria-label={walkthrough.title}>
        <p className={styles.kicker}>Animation · {total} steps · starts on an empty cluster</p>
        <h3 className={styles.title}>{walkthrough.title}</h3>
        <p className={styles.label}>What we&apos;ll do</p>
        <p className={styles.text}>{walkthrough.intro.goal}</p>
        <p className={styles.label}>Real-world example</p>
        <p className={styles.text}>{walkthrough.intro.example}</p>
        <p className={styles.label}>Steps</p>
        <ol className={styles.plan}>
          {walkthrough.steps.map((s, i) => (
            <li key={`${i}-${s.title}`}>{s.title.replace(/^\d+ · /, "")}</li>
          ))}
        </ol>
        <p className={styles.command}>$ {walkthrough.command}</p>
        <div className={styles.buttons}>
          <button
            type="button"
            className={styles.go}
            onClick={() => {
              onStep(0);
              onPlaying(true);
            }}
          >
            ▶ Start
          </button>
          <button type="button" className={styles.close} onClick={close}>
            ✕ Close
          </button>
        </div>
      </div>
    );
  }

  if (step === null || !current) {
    return (
      <div className={styles.starts}>
        {walkthroughs.map((w, i) => (
          <button
            key={w.title}
            type="button"
            className={styles.start}
            onClick={() => {
              onWalkIndex(i);
              // With an intro, show it first and wait for ▶ Start.
              onStep(w.intro ? -1 : 0);
              onPlaying(!w.intro);
            }}
          >
            ▶ {w.title}
          </button>
        ))}
      </div>
    );
  }
  const first = walkthrough.intro ? -1 : 0;

  return (
    <div className={styles.player} role="region" aria-label={walkthrough.title}>
      <p className={styles.command}>$ {walkthrough.command}</p>
      <div className={styles.progress}>
        {walkthrough.steps.map((s, i) => (
          <button
            key={`${i}-${s.title}`}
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
        <button
          type="button"
          onClick={() => {
            onStep(Math.max(first, step - 1));
            if (step === 0) onPlaying(false); // back to the intro
          }}
          disabled={step === first}
        >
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
        <button type="button" className={styles.close} onClick={close}>
          ✕ Close
        </button>
      </div>
    </div>
  );
}
