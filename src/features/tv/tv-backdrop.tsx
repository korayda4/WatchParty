"use client";

import { useReducedMotion } from "framer-motion";
import { useEffect, useRef, type CSSProperties } from "react";

/**
 * The room the TV stands in: a wall lit from the middle and dark at the edges, a fine grid of
 * barely-there dots, and the screen's colours spilling very softly onto it (like bias lighting).
 * With a mouse the dots round the cursor brighten a little and the spilled light shifts a touch,
 * so the TV seems to stand in front of the wall.
 *
 * Soft gradients only, moved with transform/opacity (no blur filters), so it stays cheap.
 */

/** Light spilling from the screen onto the wall: same colours as the screen's corner glow, kept faint. */
const SPILL = [
  { at: "left-[8%] top-[6%]", color: "255 55 95", alpha: 0.07, duration: 17, delay: 0 },
  { at: "right-[8%] top-[4%]", color: "191 90 242", alpha: 0.045, duration: 21, delay: -6 },
  { at: "right-[6%] bottom-[6%]", color: "100 210 255", alpha: 0.065, duration: 19, delay: -11 },
  { at: "left-[6%] bottom-[4%]", color: "255 159 10", alpha: 0.04, duration: 23, delay: -3 },
] as const;

/** Small dots on a 20 px grid. */
const dots = (alpha: number): CSSProperties => ({
  backgroundImage: `radial-gradient(circle, rgb(255 255 255 / ${alpha}) 0.9px, transparent 1.4px)`,
  backgroundSize: "20px 20px",
  backgroundPosition: "center",
});
/** The grid at 0.1 opacity. */
const DOTS = dots(0.1);
/** Laid over the grid round the cursor: 0.1 under 0.056 adds up to 0.15. */
const DOTS_HOVER: CSSProperties = {
  ...dots(0.056),
  maskImage: "radial-gradient(180px circle at var(--tv-mx, -999px) var(--tv-my, -999px), black 30%, transparent 100%)",
};

export function TvBackdrop() {
  const ref = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();

  // Pointer → --tv-mx / --tv-my (cursor in px, for the brighter dots) and, unless motion is reduced,
  // --tv-px / --tv-py in [-0.5, 0.5] (for the light's shift). At most once a frame; mouse/trackpad only.
  useEffect(() => {
    const el = ref.current;
    if (!el || !window.matchMedia("(pointer: fine)").matches) return;
    let frame = 0;
    let cx = 0;
    let cy = 0;
    const onMove = (e: PointerEvent) => {
      cx = e.clientX;
      cy = e.clientY;
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        const box = el.getBoundingClientRect();
        el.style.setProperty("--tv-mx", `${Math.round(cx - box.left)}px`);
        el.style.setProperty("--tv-my", `${Math.round(cy - box.top)}px`);
        el.dataset.pointer = "";
        if (still) return;
        el.style.setProperty("--tv-px", (cx / window.innerWidth - 0.5).toFixed(3));
        el.style.setProperty("--tv-py", (cy / window.innerHeight - 0.5).toFixed(3));
      });
    };
    // Left the window: the brighter dots fade out.
    const onOut = (e: PointerEvent) => {
      if (!e.relatedTarget) delete el.dataset.pointer;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerout", onOut);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerout", onOut);
      cancelAnimationFrame(frame);
    };
  }, [still]);

  return (
    <div ref={ref} aria-hidden className="group/tv pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      {/* The wall: a little lighter behind the TV, falling off into the dark at the edges. */}
      <div
        className="absolute inset-0"
        style={{ background: "radial-gradient(ellipse 75% 65% at 50% 48%, #15181d 0%, #101216 52%, #08090b 100%)" }}
      />

      {/* Dot grid, fading out towards the far edges; a touch brighter round the cursor. */}
      <div className="absolute inset-0 [mask-image:radial-gradient(ellipse_80%_75%_at_50%_50%,black_45%,transparent_100%)]">
        <div className="absolute inset-0" style={DOTS} />
        <div
          className="absolute inset-0 opacity-0 transition-opacity duration-500 group-data-pointer/tv:opacity-100"
          style={DOTS_HOVER}
        />
      </div>

      {/* Colour spilling from the screen, breathing slowly; shifts a little with the mouse. */}
      <div
        className="absolute inset-0 transition-[translate] duration-700 ease-out"
        style={{ translate: "calc(var(--tv-px, 0) * -10px) calc(var(--tv-py, 0) * -10px)" }}
      >
        {SPILL.map((s) => (
          <div
            key={s.color}
            className={`tv-glow absolute size-[55vmax] max-h-225 max-w-225 -translate-1/2 rounded-full ${s.at}`}
            style={{
              background: `radial-gradient(circle, rgb(${s.color} / ${s.alpha}) 0%, rgb(${s.color} / ${s.alpha * 0.35}) 35%, transparent 68%)`,
              animationDuration: `${s.duration}s`,
              animationDelay: `${s.delay}s`,
            }}
          />
        ))}
      </div>

      {/* A faint pool of light on the floor under the set, so it stands somewhere. */}
      <div
        className="absolute bottom-[3%] left-1/2 h-[14vh] w-[min(80vw,1100px)] -translate-x-1/2 max-sm:hidden"
        style={{ background: "radial-gradient(ellipse 50% 50% at 50% 50%, rgb(100 210 255 / 0.03), transparent 70%)" }}
      />
    </div>
  );
}
