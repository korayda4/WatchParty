"use client";

import { memo, useId, type CSSProperties } from "react";
import { cn } from "@/core/lib/cn";
import { Chat, FilmReel, Headphones, Heart, Mic, Play, Popcorn, Sparkle, Television, VideoCamera } from "./icons";

const ICONS = [Popcorn, Play, FilmReel, Chat, Heart, Mic, Television, Headphones, VideoCamera, Sparkle];

/**
 * Faint cinema icons (popcorn, film, play, chat…) tiled over the parent; still by default, can drift sideways.
 * One tile is drawn once as an SVG pattern and the browser repeats it, so a whole screen costs
 * the same as a card header. Colour and strength come from the text colour, e.g. `text-white/[0.06]`.
 */
export const IconPattern = memo(function IconPattern({
  cell = 28,
  cols = 10,
  rows = 6,
  icon = 14,
  duration = 0,
  className,
}: {
  /** Grid step in px. */
  cell?: number;
  cols?: number;
  rows?: number;
  /** Icon size in px. */
  icon?: number;
  /** Seconds to drift by one tile; 0 keeps it still. */
  duration?: number;
  className?: string;
}) {
  const id = `icon-pattern-${useId().replace(/[^\w-]/g, "")}`;
  const width = cols * cell;
  const height = rows * cell;

  const marks = [];
  for (let row = 0; row < rows; row++) {
    // Odd rows sit half a step over (brick layout); the extra one at -1 is the last one wrapping round.
    const offset = row % 2 ? cell / 2 : 0;
    for (let col = offset ? -1 : 0; col < cols; col++) {
      const Icon = ICONS[(((col + cols) % cols) * 3 + row * 7) % ICONS.length];
      const x = col * cell + offset + (cell - icon) / 2;
      const y = row * cell + (cell - icon) / 2;
      const turn = ((((col + cols) % cols) + row) % 5 - 2) * 9;
      marks.push(
        <g key={`${row}:${col}`} transform={`rotate(${turn} ${x + icon / 2} ${y + icon / 2})`}>
          <Icon weight="fill" size={icon} x={x} y={y} />
        </g>,
      );
    }
  }

  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      <svg
        className={cn("absolute inset-y-0 left-0 h-full", duration > 0 && "pattern-drift")}
        style={{ width: `calc(100% + ${width}px)`, "--pattern-shift": `-${width}px`, animationDuration: `${duration}s` } as CSSProperties}
      >
        <defs>
          <pattern id={id} width={width} height={height} patternUnits="userSpaceOnUse">
            {marks}
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${id})`} />
      </svg>
    </div>
  );
});
