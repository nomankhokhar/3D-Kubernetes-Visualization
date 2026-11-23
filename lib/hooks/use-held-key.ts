"use client";

import { useEffect, useState } from "react";

/** True while any of `keys` (KeyboardEvent.key values) is held down. Resets when the window loses focus. */
export function useHeldKey(keys: string[]): boolean {
  const [held, setHeld] = useState(false);
  const keyList = keys.join(",");

  useEffect(() => {
    const watched = new Set(keyList.split(","));
    const down = (e: KeyboardEvent) => watched.has(e.key) && setHeld(true);
    const up = (e: KeyboardEvent) => watched.has(e.key) && setHeld(false);
    const reset = () => setHeld(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", reset);
    };
  }, [keyList]);

  return held;
}
