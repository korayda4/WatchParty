"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/core/lib/cn";
import { clampAspect, type TileShape } from "../layout";
import { CameraTile, type CameraTileModel } from "./camera-tile";

const GAP = 8;
const EASE = { duration: 0.26, ease: [0.22, 1, 0.36, 1] as const };

/** Long side of a small tile: about a third of the stage's short side, within reason. */
const smallSide = (w: number, h: number) => Math.min(200, Math.max(88, Math.min(w, h) * 0.3));

/**
 * Theater, fullscreen and phones: cameras float over the stage at the top right,
 * below the stream-health chip, clear of the voice overlay (top left) and the
 * floating messages (bottom right). Tap a tile to enlarge it, tap again to shrink.
 */
export function CameraFloating({
  tiles,
  shapes,
  onAspect,
  top,
  right,
  maxColumn = 0.6,
  className,
}: {
  tiles: CameraTileModel[];
  shapes: TileShape[];
  onAspect: (id: CameraTileModel["id"], aspect: number) => void;
  /** Distance from the stage's top / right edge (CSS lengths, may include safe-area insets). */
  top: string;
  right: string;
  /** Share of the stage height the column may take (less while the chat drawer covers the bottom). */
  maxColumn?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState({ width: 0, height: 0 });
  const [large, setLarge] = useState<Record<string, boolean>>({});

  // Size against the stage (this list's positioned parent).
  useLayoutEffect(() => {
    const el = ref.current?.parentElement;
    if (!el) return;
    // Also fires once right away (ResizeObserver reports the initial size).
    const ro = new ResizeObserver(() =>
      setStage((s) => (s.width === el.clientWidth && s.height === el.clientHeight ? s : { width: el.clientWidth, height: el.clientHeight })),
    );
    ro.observe(el);
    return () => {
      ro.disconnect();
      // Transient: a page shown again after navigating away starts with small tiles.
      setLarge({});
    };
  }, []);

  const base = smallSide(stage.width, stage.height);
  let sized = shapes.map((s) => {
    const a = clampAspect(s.aspect);
    const long = large[s.id] ? base * 2 : base;
    let w = a >= 1 ? long : long * a;
    let h = a >= 1 ? long / a : long;
    // Never wider than about half the stage.
    const maxW = stage.width * 0.48;
    if (w > maxW && maxW > 0) {
      h *= maxW / w;
      w = maxW;
    }
    return { id: s.id, w, h };
  });
  // The column stays in the upper part, so the messages at the bottom right keep their place.
  const limit = stage.height * maxColumn;
  const column = sized.reduce((sum, t) => sum + t.h, 0) + GAP * Math.max(0, sized.length - 1);
  if (column > limit && limit > 0) {
    const k = (limit - GAP * Math.max(0, sized.length - 1)) / (column - GAP * Math.max(0, sized.length - 1));
    sized = sized.map((t) => ({ ...t, w: t.w * k, h: t.h * k }));
  }

  return (
    <div
      ref={ref}
      className={cn("pointer-events-none absolute flex flex-col items-end transition-[top,right] duration-300 ease-out", className)}
      style={{ top, right, gap: GAP }}
    >
      <AnimatePresence initial={false}>
        {stage.width > 0 &&
          sized.map((s) => {
            const tile = tiles.find((t) => t.id === s.id);
            if (!tile) return null;
            const isLarge = !!large[s.id];
            return (
              <motion.button
                key={s.id}
                type="button"
                initial={{ opacity: 0, scale: 0.9, width: s.w, height: s.h }}
                animate={{ opacity: 1, scale: 1, width: s.w, height: s.h }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={EASE}
                onClick={() => setLarge((l) => ({ ...l, [s.id]: !l[s.id] }))}
                aria-label={`${tile.id === "me" ? "Kameran" : `${tile.name} kamerası`}: ${isLarge ? "küçült" : "büyüt"}`}
                className="pointer-events-auto block shrink-0 cursor-pointer rounded-md shadow-float ring-1 ring-white/10"
              >
                <CameraTile tile={tile} compact={!isLarge} onAspect={onAspect} />
              </motion.button>
            );
          })}
      </AnimatePresence>
    </div>
  );
}
