import { cn } from "@/core/lib/cn";
import { IconPattern } from "./icon-pattern";

/** Party-coloured light glowing softly from the corners. */
export const AMBIENT_GLOW = [
  "radial-gradient(70% 60% at 0% 0%, rgb(255 55 95 / 0.06), transparent 70%)",
  "radial-gradient(55% 50% at 100% 0%, rgb(191 90 242 / 0.035), transparent 70%)",
  "radial-gradient(70% 65% at 100% 100%, rgb(100 210 255 / 0.055), transparent 70%)",
  "radial-gradient(55% 50% at 0% 100%, rgb(255 159 10 / 0.03), transparent 70%)",
].join(", ");

/**
 * Soft ambience for a dark surface (the TV screen, the empty stage): coloured light in the
 * corners and barely-there cinema icons (still, never moving), both kept clear of the middle.
 * Fills its positioned parent; put it first so the content paints over it.
 */
export function Ambient({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0", className)}>
      <div className="absolute inset-0" style={{ background: AMBIENT_GLOW }} />
      <IconPattern
        cell={44}
        cols={12}
        rows={8}
        icon={16}
        className="text-white/[0.022] [mask-image:radial-gradient(72%_68%_at_50%_50%,transparent_32%,black_96%)]"
      />
    </div>
  );
}
