"use client";

import type { ComponentType } from "react";
import { cn } from "@/core/lib/cn";
import { Button } from "@/core/ui/button";
import { SignalFull, SignalLow, SignalMedium, SignalNone, SignalSlash } from "@/core/ui/icons";
import type { HealthLevel } from "../evaluate";
import type { HealthState } from "../use-connection-health";

type IconProps = { className?: string; weight?: "regular" | "bold" | "fill" };

/** Issues the viewer can see in the picture itself. */
const VISIBLE_ISSUES = new Set(["freeze", "dropped", "fps", "bandwidth"]);

export const LEVEL_META: Record<HealthLevel, { Icon: ComponentType<IconProps>; tone: string; label: string }> = {
  good: { Icon: SignalFull, tone: "text-success", label: "İyi" },
  fair: { Icon: SignalMedium, tone: "text-warning", label: "Orta" },
  poor: { Icon: SignalLow, tone: "text-danger", label: "Zayıf" },
  unknown: { Icon: SignalNone, tone: "text-muted", label: "Ölçülüyor" },
  offline: { Icon: SignalSlash, tone: "text-subtle", label: "Bağlı değil" },
};

/** Signal-strength button: colour + bars at a glance, details on click. Hidden while nobody is connected. */
export function ConnectionIndicator({
  health,
  onOpen,
  overlay,
  className,
}: {
  health: HealthState;
  onOpen: () => void;
  overlay?: boolean;
  className?: string;
}) {
  if (health.level === "offline") return null;
  const m = LEVEL_META[health.level];
  return (
    <Button
      variant={overlay ? "material" : "ghost"}
      size="sm"
      onClick={onOpen}
      title={`${health.headline}. Ayrıntılar ve çözümler için tıkla.`}
      aria-label={`Bağlantı: ${m.label}. ${health.headline}`}
      className={cn("gap-1.5", className)}
    >
      <m.Icon weight="bold" className={m.tone} />
      <span className={cn("hidden md:inline", overlay ? "text-white" : "text-fg")}>{m.label}</span>
    </Button>
  );
}

/**
 * Shown over the video only while the picture visibly suffers (stutter, dropped
 * frames, a collapsing frame rate). Network numbers alone never put it on screen.
 */
export function StreamHealthChip({ health, onOpen }: { health: HealthState; onOpen: () => void }) {
  if (!health.sharing || (health.level !== "fair" && health.level !== "poor")) return null;
  const top = health.issues.find((x) => x.severity !== "info" && VISIBLE_ISSUES.has(x.id));
  if (!top) return null;
  const m = LEVEL_META[health.level];
  return (
    <button
      type="button"
      onClick={onOpen}
      className="material flex max-w-[min(28rem,80vw)] cursor-pointer items-center gap-2 rounded-md py-1.5 pr-3 pl-2 text-xs text-white shadow-float"
    >
      <m.Icon weight="bold" className={cn("size-4 shrink-0", m.tone)} />
      <span className="truncate">{top.title}</span>
      <span className="shrink-0 font-semibold text-accent">Düzelt</span>
    </button>
  );
}
