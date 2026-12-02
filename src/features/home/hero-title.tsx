"use client";

import { motion, useReducedMotion } from "framer-motion";

const EASE = [0.22, 1, 0.36, 1] as const;
const PARTY_DELAY = 0.85;

/**
 * The header wordmark's twinkling confetti, sized for the hero and tucked right
 * against the letters (positions in em, so they stay put at every size).
 */
const CONFETTI = [
  { className: "top-[0.04em] left-[1%] size-[0.07em] rounded-full", color: "#ffd60a", delay: "0s" },
  { className: "top-[0.14em] left-[26%] size-[0.05em] rounded-full", color: "#bf5af2", delay: "1.6s" },
  { className: "-top-[0.01em] left-[47%] h-[0.1em] w-[0.045em] rounded-[1px]", color: "#64d2ff", delay: "0.6s" },
  { className: "top-[0.12em] -right-[0.07em] size-[0.06em] rounded-full", color: "#ff375f", delay: "1.2s" },
  { className: "bottom-[0.04em] right-[17%] h-[0.045em] w-[0.1em] rounded-[1px]", color: "#30d158", delay: "1.8s" },
  { className: "bottom-[0.2em] -left-[0.07em] h-[0.09em] w-[0.04em] rounded-[1px]", color: "#ff9f0a", delay: "0.9s" },
] as const;

/** "Watch" types in letter by letter, then "Party" pops in with the wordmark's twinkling confetti. */
export function HeroTitle() {
  const still = useReducedMotion();

  return (
    <h1
      aria-label="WatchParty"
      className="relative flex items-baseline text-5xl leading-none font-bold tracking-[-0.04em] whitespace-nowrap select-none sm:text-7xl lg:text-8xl xl:text-9xl"
    >
      <span aria-hidden className="flex text-fg">
        {"Watch".split("").map((ch, i) => (
          <motion.span
            key={i}
            className="inline-block"
            initial={still ? false : { opacity: 0, y: 36, filter: "blur(14px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            transition={{ delay: 0.1 + i * 0.075, duration: 0.7, ease: EASE }}
          >
            {ch}
          </motion.span>
        ))}
      </span>

      <motion.span
        aria-hidden
        className="relative inline-block"
        initial={still ? false : { opacity: 0, scale: 0.55, y: 24 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ delay: PARTY_DELAY, type: "spring", stiffness: 260, damping: 14, mass: 0.9 }}
      >
        <span className="party-text" style={{ animationDuration: "3.6s" }}>
          Party
        </span>
        {CONFETTI.map((c) => (
          <span
            key={c.delay}
            className={`party-confetti pointer-events-none absolute ${c.className}`}
            style={{ backgroundColor: c.color, animationDelay: c.delay }}
          />
        ))}
      </motion.span>
    </h1>
  );
}
