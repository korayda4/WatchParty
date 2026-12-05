"use client";

import { useEffect, useState } from "react";
import { isSpeaking } from "./use-audio-level";

/** The film stays lowered this long after the last word, so it doesn't pump up and down between words. */
const RELEASE_MS = 900;

/**
 * True while anyone in the voice chat is talking, held briefly after they stop.
 *
 * Drives "lower the film under speech": while someone talks, a quieter film
 * is easier to hear over, and without headphones it leaks less into the mic.
 */
export function useTalking(levels: number[], holdMs = RELEASE_MS): boolean {
  const active = levels.some(isSpeaking);
  const [held, setHeld] = useState(false);

  // Start holding the moment speech appears (derived state, set during render).
  if (active && !held) setHeld(true);

  useEffect(() => {
    if (active) return;
    const id = setTimeout(() => setHeld(false), holdMs);
    return () => clearTimeout(id);
  }, [active, holdMs]);

  return active || held;
}
