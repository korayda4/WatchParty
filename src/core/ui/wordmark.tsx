"use client";

import { cva, type VariantProps } from "class-variance-authority";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { cn } from "@/core/lib/cn";

const EASE = [0.22, 1, 0.36, 1] as const;

const wordmarkVariants = cva("inline-flex items-baseline whitespace-nowrap leading-none select-none", {
  variants: {
    size: {
      /** Headers / navigation. */
      sm: "text-[15px] font-semibold tracking-tight sm:text-[17px]",
      /** Card and dialog headers. */
      md: "text-[26px] font-bold tracking-[-0.03em]",
      /** Landing hero. */
      lg: "text-5xl font-bold tracking-[-0.035em] sm:text-7xl",
    },
  },
  defaultVariants: { size: "sm" },
});

/** Confetti bits around "Party": position, shape, colour and timing (sizes in em, so they scale with the type). */
const CONFETTI = [
  { className: "-top-[0.2em] left-[8%] size-[0.16em] rounded-full bg-[#ffd60a]", delay: "0s" },
  { className: "-top-[0.12em] left-[58%] h-[0.2em] w-[0.12em] rounded-[1px] bg-[#64d2ff]", delay: "0.6s" },
  { className: "top-[0.05em] -right-[0.3em] size-[0.13em] rounded-full bg-[#ff375f]", delay: "1.2s" },
  { className: "-bottom-[0.05em] -right-[0.18em] h-[0.12em] w-[0.18em] rounded-[1px] bg-[#30d158]", delay: "1.8s" },
] as const;

export type WordmarkProps = VariantProps<typeof wordmarkVariants> & {
  className?: string;
  /** "watch" renders "WatchParty"; "games" clips smoothly to "Party Tonight". */
  mode?: "watch" | "games";
};

/**
 * "WatchParty" ↔ "Party Tonight" — rainbow "Party" glides smoothly via layout while
 * "Watch" clips out on the left and "Tonight" clips in on the right.
 */
export function Wordmark({ size, className, mode = "watch" }: WordmarkProps) {
  const still = useReducedMotion();
  const isGames = mode === "games";

  const clipInitial = still
    ? { opacity: 0 }
    : { y: "105%", opacity: 0, clipPath: "inset(100% 0% 0% 0%)", filter: "blur(2px)" };
  const clipAnimate = still
    ? { opacity: 1 }
    : { y: "0%", opacity: 1, clipPath: "inset(0% 0% 0% 0%)", filter: "blur(0px)" };
  const clipExit = still
    ? { opacity: 0 }
    : { y: "-105%", opacity: 0, clipPath: "inset(0% 0% 100% 0%)", filter: "blur(2px)" };

  return (
    <span className={cn(wordmarkVariants({ size }), className)}>
      {/* Left slot: "Watch" in Watch mode */}
      <AnimatePresence mode="popLayout" initial={false}>
        {!isGames && (
          <motion.span
            key="watch-word"
            layout={!still}
            initial={clipInitial}
            animate={clipAnimate}
            exit={clipExit}
            transition={{ duration: still ? 0.12 : 0.38, ease: EASE }}
            className="inline-block overflow-hidden text-fg"
          >
            Watch
          </motion.span>
        )}
      </AnimatePresence>

      {/* Center/Anchor: rainbow "Party" glides smoothly between right & left */}
      <motion.span
        layout={!still}
        transition={{ duration: 0.38, ease: EASE }}
        className="relative inline-block"
      >
        <span className="party-text">Party</span>
        <span aria-hidden className="pointer-events-none absolute inset-0">
          {CONFETTI.map((c) => (
            <span key={c.delay} className={cn("party-confetti absolute", c.className)} style={{ animationDelay: c.delay }} />
          ))}
        </span>
      </motion.span>

      {/* Right slot: "Tonight" in Games mode */}
      <AnimatePresence mode="popLayout" initial={false}>
        {isGames && (
          <motion.span
            key="tonight-word"
            layout={!still}
            initial={clipInitial}
            animate={clipAnimate}
            exit={clipExit}
            transition={{ duration: still ? 0.12 : 0.38, ease: EASE }}
            className="ml-[0.24em] inline-block overflow-hidden text-fg"
          >
            Tonight
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}
