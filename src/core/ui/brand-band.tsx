"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { ComponentType, CSSProperties, ReactNode } from "react";
import { cn } from "@/core/lib/cn";
import { IconPattern } from "./icon-pattern";
import { Close, Sparkle } from "./icons";

/**
 * The branded look shared by the tour card and the dialogs: a dark band at the top, lit softly
 * in two colours from opposite corners under faint cinema icons, and a glossy icon tile sitting
 * half over its lower edge.
 */

export type BadgeIcon = ComponentType<{ className?: string; weight?: "regular" | "bold" | "fill" | "duotone" }>;
/** Two colours: the badge gradient runs from the first to the second, the band glows with both. */
export type Tint = readonly [string, string];

export const DEFAULT_TINT: Tint = ["#ff375f", "#64d2ff"];

/** Hex alpha of the two corner glows. */
const GLOW = { normal: ["38", "30"], soft: ["26", "1f"] } as const;

export function BrandBand({
  tint = DEFAULT_TINT,
  height,
  hero = false,
  soft = false,
  className,
  children,
}: {
  tint?: Tint;
  height: number;
  /** Icons kept clear of the middle (a centred wordmark) instead of the left. */
  hero?: boolean;
  /** Fainter glow, for surfaces that stay open a while (dialogs). */
  soft?: boolean;
  className?: string;
  /** Wordmark, close button…: placed absolutely. */
  children?: ReactNode;
}) {
  const [a, b] = tint;
  const [ga, gb] = GLOW[soft ? "soft" : "normal"];
  return (
    <div className={cn("relative shrink-0 overflow-hidden bg-[#121419]", className)} style={{ height }}>
      {/* A new tint fades over the old one. */}
      <AnimatePresence initial={false}>
        <motion.div
          key={`${a}${b}`}
          aria-hidden
          className="absolute inset-0"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.45 }}
          style={{
            background: `radial-gradient(120% 130% at 0% 0%, ${a}${ga} 0%, transparent 58%), radial-gradient(120% 140% at 100% 100%, ${b}${gb} 0%, transparent 62%)`,
          }}
        />
      </AnimatePresence>
      {/* Texture stays clear of the wordmark: around it on a hero, to the right on a band. */}
      <IconPattern
        className={cn(
          "text-white/[0.045]",
          hero
            ? "[mask-image:radial-gradient(60%_48%_at_50%_42%,transparent_35%,black_100%)]"
            : "[mask-image:linear-gradient(90deg,transparent_18%,black_62%)]",
        )}
      />
      <div aria-hidden className="absolute inset-0 bg-linear-to-b from-transparent from-50% to-black/30" />
      {children}
    </div>
  );
}

/** Close button for the band's top-right corner; give it its `top`. */
export function BandClose({ onClick, label = "Kapat", className }: { onClick: () => void; label?: string; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn(
        "absolute right-2 flex size-7 cursor-pointer items-center justify-center rounded-md text-white/60 transition-colors hover:bg-white/10 hover:text-white",
        className,
      )}
    >
      <Close className="size-3.5" />
    </button>
  );
}

/** Party-coloured sprinkles round the badge (same twinkle as the wordmark's). */
const SPRINKLES = [
  { className: "-top-1.5 -right-2 size-1.5 rounded-full", color: "#ffd60a", delay: "0s" },
  { className: "top-2 -left-2.5 h-2 w-1 rounded-[1px]", color: "#64d2ff", delay: "0.7s" },
  { className: "-bottom-1 -right-2.5 h-1 w-2 rounded-[1px]", color: "#ff375f", delay: "1.4s" },
] as const;

const BADGE_SIZE = {
  sm: { box: "size-6 rounded-[8px] [&_svg]:size-3.5", ring: 3 },
  md: { box: "size-12 rounded-[15px] [&_svg]:size-6", ring: 4 },
  lg: { box: "size-16 rounded-[20px] [&_svg]:size-8", ring: 4 },
} as const;

/**
 * Glossy gradient tile with an icon, ringed in the card's colour so it cuts cleanly out of the band.
 * Pops in when it mounts (give it a new `key` to pop again); can float gently and twinkle.
 */
export function IconBadge({
  icon: Icon = Sparkle,
  tint = DEFAULT_TINT,
  size = "md",
  float = false,
  sprinkles = false,
  className,
  style,
}: {
  icon?: BadgeIcon;
  tint?: Tint;
  size?: keyof typeof BADGE_SIZE;
  float?: boolean;
  sprinkles?: boolean;
  /** Position it here (e.g. `absolute`). */
  className?: string;
  style?: CSSProperties;
}) {
  const still = useReducedMotion();
  const [a, b] = tint;
  const { box, ring } = BADGE_SIZE[size];
  return (
    <motion.div
      aria-hidden
      className={cn("shrink-0", className)}
      style={style}
      initial={still ? false : { scale: 0.4, opacity: 0, rotate: -14 }}
      animate={{ scale: 1, opacity: 1, rotate: 0 }}
      transition={{ type: "spring", stiffness: 420, damping: 17 }}
    >
      <motion.div
        className={cn("relative flex items-center justify-center text-white", box)}
        style={{
          background: `linear-gradient(135deg, ${a}, ${b})`,
          boxShadow: `0 0 0 ${ring}px var(--color-surface), 0 12px 24px -8px ${a}99, inset 0 1px 0 rgb(255 255 255 / 0.35)`,
        }}
        animate={float && !still ? { y: [0, -3, 0] } : undefined}
        transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
      >
        <Icon weight="fill" className="drop-shadow-[0_1px_1px_rgb(0_0_0/0.25)]" />
        {sprinkles &&
          SPRINKLES.map((p) => (
            <span
              key={p.delay}
              className={cn("party-confetti absolute", p.className)}
              style={{ background: p.color, animationDelay: p.delay }}
            />
          ))}
      </motion.div>
    </motion.div>
  );
}
