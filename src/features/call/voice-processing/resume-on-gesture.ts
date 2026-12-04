const GESTURES = ["pointerdown", "keydown", "touchend"] as const;

/**
 * Keeps an AudioContext running despite the autoplay policy.
 *
 * A context made before the page got a click (e.g. right after a reload) starts "suspended"
 * and stays silent until `resume()` is called from a user gesture. This tries now, then again
 * on the next click / key / tap, and stops listening once the context runs.
 * Returns a cleanup function.
 */
export function resumeOnGesture(ctx: AudioContext): () => void {
  const opts = { capture: true, passive: true } as const;
  const resume = () => {
    const state = ctx.state as string; // Safari also reports "interrupted"
    if (state === "suspended" || state === "interrupted") void ctx.resume().catch(() => {});
  };
  const stop = () => {
    GESTURES.forEach((g) => window.removeEventListener(g, resume, opts));
    ctx.removeEventListener("statechange", onState);
  };
  const onState = () => {
    if (ctx.state === "running" || ctx.state === "closed") stop();
  };

  resume();
  if (ctx.state === "running" || ctx.state === "closed") return () => {};
  GESTURES.forEach((g) => window.addEventListener(g, resume, opts));
  ctx.addEventListener("statechange", onState);
  return stop;
}
