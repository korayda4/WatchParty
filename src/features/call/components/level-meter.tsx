import { cn } from "@/core/lib/cn";

export function LevelMeter({ level, bars = 24, className }: { level: number; bars?: number; className?: string }) {
  const lit = Math.round(level * bars);
  return (
    <div className={cn("flex h-1.5 gap-0.5", className)} aria-hidden>
      {Array.from({ length: bars }, (_, i) => (
        <span key={i} className={cn("flex-1 rounded-[2px] transition-colors duration-75", i < lit ? "bg-success" : "bg-surface-3")} />
      ))}
    </div>
  );
}
