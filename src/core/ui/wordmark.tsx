import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/core/lib/cn";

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

export type WordmarkProps = VariantProps<typeof wordmarkVariants> & { className?: string };

/** "WatchParty" — plain "Watch", festive multicolour "Party". Text only, no logo glyph. */
export function Wordmark({ size, className }: WordmarkProps) {
  return (
    <span className={cn(wordmarkVariants({ size }), className)}>
      <span className="text-fg">Watch</span>
      <span className="relative inline-block">
        <span className="party-text">Party</span>
        <span aria-hidden className="pointer-events-none absolute inset-0">
          {CONFETTI.map((c) => (
            <span key={c.delay} className={cn("party-confetti absolute", c.className)} style={{ animationDelay: c.delay }} />
          ))}
        </span>
      </span>
    </span>
  );
}
