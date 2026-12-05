"use client";

import { useAnimate, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from "react";
import { cn } from "@/core/lib/cn";
import { Ambient } from "@/core/ui/ambient";
import { TvBackdrop } from "./tv-backdrop";

/** A glitch now and then (every 12–25 s), at a random moment, never on a beat. */
const GLITCH_MIN_MS = 12_000;
const GLITCH_SPREAD_MS = 13_000;
/** One glitch is a few very short frames, like a broadcast losing signal for an instant. */
const FRAME_MS = [60, 50, 70] as const;
/** The cut into the room: a longer, harder break-up. */
const CUT_FRAME_MS = [50, 40, 60, 45, 70] as const;

/** White static (SVG turbulence), tiled; alpha comes from the noise itself. */
const NOISE = `url("data:image/svg+xml;utf8,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.95' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.6 -0.5'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>",
)}")`;

type Band = { id: number; top: number; height: number; shift: number };
type Frame = { noise: number; noiseAt: string; bands: Band[]; jolt: number };

const rand = (min: number, max: number) => min + Math.random() * (max - min);

/** A frame of signal loss: static, a few torn horizontal slices with colour fringes, a tiny jolt. */
function makeFrame(strength: number): Frame {
  return {
    noise: 0.05 + strength * 0.09,
    noiseAt: `${Math.round(rand(0, 180))}px ${Math.round(rand(0, 180))}px`,
    bands: Array.from({ length: Math.round(rand(1, 2 + strength * 3)) }, (_, id) => ({
      id,
      top: rand(4, 92),
      height: rand(0.4, 1.5 + strength * 4),
      shift: rand(-4, 4) * strength,
    })),
    jolt: rand(-0.6, 0.6) * strength,
  };
}

export type TvHandle = {
  /** Film-intro exit: the picture breaks up, the screen grows to fill the window, the signal flickers out. Resolves when done. */
  zoomIn(): Promise<void>;
  /** Channel change: a glitch and the picture goes dark, the TV itself stays. Resolves when the screen is empty. */
  switchOut(): Promise<void>;
};

/**
 * Full-window page with the TV in the middle: home, lobby and the "waiting" screens all live on it.
 * The padding keeps the TV clear of the notch / home indicator (the page is drawn edge to edge).
 */
export function TvPage({ children, corner, ref }: { children: ReactNode; corner?: ReactNode; ref?: Ref<TvHandle> }) {
  return (
    <main className="relative isolate flex h-dvh items-center justify-center overflow-hidden pt-[calc(env(safe-area-inset-top)+0.75rem)] pr-[calc(env(safe-area-inset-right)+0.75rem)] pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pl-[calc(env(safe-area-inset-left)+0.75rem)]">
      <TvBackdrop />
      <TvStage ref={ref} corner={corner}>
        {children}
      </TvStage>
    </main>
  );
}

/**
 * A still television whose screen holds the page content. Every few seconds the
 * "broadcast" breaks up for a split second (static, torn lines, a small jolt),
 * content included, then it is black and quiet again.
 */
export function TvStage({ children, corner, ref }: { children: ReactNode; corner?: ReactNode; ref?: Ref<TvHandle> }) {
  const still = useReducedMotion();
  const [frame, setFrame] = useState<Frame | null>(null);
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const tvRef = useRef<HTMLDivElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const leaving = useRef(false);

  const later = useCallback((fn: () => void, ms: number) => void timers.current.push(setTimeout(fn, ms)), []);

  /** Play one glitch; returns its length in ms. */
  const burst = useCallback((frames: readonly number[] = FRAME_MS) => {
    let at = 0;
    frames.forEach((ms, i) => {
      const strength = i % 2 === 1 ? 1 : 0.55;
      later(() => setFrame(makeFrame(strength)), at);
      at += ms;
    });
    later(() => setFrame(null), at);
    return at;
  }, [later]);

  useEffect(() => {
    if (still) return;
    const loop = () => {
      if (leaving.current) return;
      const length = burst();
      later(loop, length + GLITCH_MIN_MS + Math.random() * GLITCH_SPREAD_MS);
    };
    later(loop, 2_200);
    return () => {
      timers.current.forEach(clearTimeout);
      timers.current = [];
    };
  }, [still, burst, later]);

  // Switched on: the picture comes in through a glitch, like a new channel.
  useEffect(() => {
    const content = contentRef.current;
    if (still || !content) return;
    burst();
    void animate(content, { opacity: [0, 1], filter: ["blur(6px)", "blur(0px)"] }, { duration: 0.4, ease: "easeOut" });
  }, [still, burst, animate]);

  useImperativeHandle(
    ref,
    () => ({
      async switchOut() {
        const content = contentRef.current;
        if (still || !content) return;
        burst();
        await animate(content, { opacity: 0, filter: "blur(6px)" }, { duration: 0.28, ease: "easeIn" });
      },
      async zoomIn() {
        const tv = tvRef.current;
        const screen = screenRef.current;
        const content = contentRef.current;
        if (still || !tv || !screen || !content) return;
        leaving.current = true;
        burst();
        const r = screen.getBoundingClientRect();
        const scale = Math.max(window.innerWidth / r.width, window.innerHeight / r.height) * 1.06;
        await Promise.all([
          animate(content, { opacity: 0, scale: 0.97, filter: "blur(8px)" }, { duration: 0.35, ease: "easeIn" }),
          animate(tv, { scale }, { duration: 1.05, delay: 0.18, ease: [0.76, 0, 0.24, 1] }),
        ]);
        // The screen now fills the window: the signal breaks up once more, then the room takes over.
        const length = burst(CUT_FRAME_MS);
        await new Promise((r) => setTimeout(r, length));
      },
    }),
    [still, burst, animate],
  );

  return (
    <div ref={scope} className="relative flex size-full items-center justify-center">
      {/*
        Phones: the TV takes all the room the safe area leaves, so the lobby fits instead of
        spilling out of a short 3:4 screen. Wider screens: a 16:9 set.
      */}
      <div ref={tvRef} className="relative size-full sm:aspect-video sm:h-auto sm:w-[min(90vw,calc(80dvh*16/9))]">
        {/* Bezel */}
        <div
          // Percent corners are tuned for 16:9; the tall phone set uses plain ones so they stay round.
          className="absolute inset-0 rounded-[14px] sm:rounded-[2.2%/3.9%]"
          style={{
            padding: "1.3%",
            background: "linear-gradient(180deg, #1b1e24 0%, #121418 55%, #0c0e11 100%)",
            boxShadow:
              "inset 0 1px 0 rgb(255 255 255 / 0.07), 0 0 0 1px rgb(255 255 255 / 0.04), 0 40px 120px -30px rgb(0 0 0 / 0.9)",
          }}
        >
          {/* Screen: black glass, with the page on it */}
          <div ref={screenRef} className="relative size-full overflow-hidden rounded-[10px] bg-[#050607] sm:rounded-[1.2%/2.2%]">
            {/* Soft ambience on the glass: coloured light in the corners, faint cinema icons. */}
            <Ambient />
            <div className="absolute inset-0" style={frame ? { transform: `translateX(${frame.jolt}%)` } : undefined}>
              {/*
                Too tall for the screen? It scrolls, and "safe" centring keeps the top reachable
                (plain centring would push it out of reach above the screen edge).
              */}
              <div
                ref={contentRef}
                className={cn(
                  "relative flex size-full flex-col items-center justify-center-safe overflow-y-auto overscroll-contain p-[5%]",
                  corner && "max-sm:pt-14",
                )}
              >
                {corner && <div className="absolute top-3 left-3 z-10 sm:top-[3.5%] sm:left-[2.5%]">{corner}</div>}
                {children}
              </div>
            </div>

            {frame && (
              <div aria-hidden className="pointer-events-none absolute inset-0" style={{ transform: `translateX(${frame.jolt}%)` }}>
                <div
                  className="absolute inset-0 mix-blend-screen"
                  style={{ backgroundImage: NOISE, backgroundPosition: frame.noiseAt, opacity: frame.noise }}
                />
                {frame.bands.map((b) => (
                  <div
                    key={b.id}
                    className="absolute inset-x-0"
                    style={{
                      top: `${b.top}%`,
                      height: `${b.height}%`,
                      transform: `translateX(${b.shift}%)`,
                      backgroundImage: `${NOISE}, linear-gradient(90deg, transparent, rgb(255 255 255 / 0.10) 18%, rgb(255 255 255 / 0.04) 70%, transparent)`,
                      backgroundPosition: frame.noiseAt,
                      boxShadow: "-4px 0 0 rgb(255 55 95 / 0.22), 4px 0 0 rgb(100 210 255 / 0.22)",
                    }}
                  />
                ))}
              </div>
            )}

            {/* Scanlines, tube curvature and one soft reflection: over the content too, it's on the glass. */}
            <div aria-hidden className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(to_bottom,rgb(255_255_255/0.012)_0px,rgb(255_255_255/0.012)_1px,transparent_1px,transparent_3px)]" />
            <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_70%,rgb(0_0_0/0.5)_100%)]" />
            <div aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(118deg,rgb(255_255_255/0.04)_0%,transparent_32%)]" />
          </div>
        </div>
        {/* Power light */}
        <span aria-hidden className="absolute right-[3%] bottom-[0.4%] size-0.75 rounded-full bg-danger/70 shadow-[0_0_6px_#ff453a]" />
      </div>
    </div>
  );
}
