"use client";

import { ControlButton, useReactFlow } from "@xyflow/react";
import { FIT_VIEW } from "./fit-view";

type Props = {
  /** Puts every box back where the data file placed it. */
  onReset: () => void;
};

/** Extra button in the zoom controls: reset box positions, then re-fit the view. */
export function ResetLayoutButton({ onReset }: Props) {
  const { fitView } = useReactFlow();

  const reset = () => {
    onReset();
    // Wait one frame so React Flow has the old positions back before fitting.
    requestAnimationFrame(() => fitView({ ...FIT_VIEW, duration: 300 }));
  };

  return (
    <ControlButton onClick={reset} title="Reset layout" aria-label="Reset layout">
      <svg viewBox="0 0 24 24" style={{ fill: "none" }} stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 12a9 9 0 1 0 3-6.7" />
        <path d="M3 3v6h6" />
      </svg>
    </ControlButton>
  );
}
