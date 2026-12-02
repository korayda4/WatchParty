"use client";

import { useEffect, useRef } from "react";
import type { StreamFix } from "@/features/room/protocol";
import type { FixSource } from "./use-stream-fixes";
import type { HealthState } from "./use-connection-health";

const BUFFER_COOLDOWN_MS = 30_000;
const CPU_COOLDOWN_MS = 20_000;
const RESTART_COOLDOWN_MS = 120_000;
/** Samples (×2 s) a clean, fast link may stay throttled before we re-probe. */
const STUCK_SAMPLES = 5;

/**
 * Reacts to problems on its own, always preferring fixes that keep the
 * picture sharp: more buffer for stutter, a lighter encoder for CPU limits,
 * a fresh bandwidth estimate when it is stuck low on a good link.
 */
export function useAutoFix(opts: {
  health: HealthState;
  enabled: boolean;
  applyFix: (fix: StreamFix, source?: FixSource) => Promise<boolean>;
}) {
  const { health, enabled, applyFix } = opts;
  const last = useRef({ buffer: 0, cpu: 0, restart: 0 });
  const stuck = useRef(0);

  useEffect(() => {
    if (!enabled || health.level === "offline" || health.level === "unknown") return;
    const now = Date.now();
    const t = last.current;

    // Watching the friend's share and it visibly stutters (confirmed, not a blip) → bigger playout buffer.
    const stutter = health.issues.some((x) => x.side === "me" && x.id === "freeze" && x.severity !== "info");
    if (health.sharing === "friend" && stutter && now - t.buffer > BUFFER_COOLDOWN_MS) {
      t.buffer = now;
      void applyFix("raise-buffer", "auto");
    }

    // Sharing and the CPU can't keep up → lighter encoding first, resolution last.
    if (health.sharing === "me" && health.local.cpuStreak >= 3 && now - t.cpu > CPU_COOLDOWN_MS) {
      t.cpu = now;
      void (async () => {
        for (const fix of ["hardware-codec", "lower-fps", "priority-detail"] as const) {
          if (await applyFix(fix, "auto")) break;
        }
      })();
    }

    // Sharing over a clean, fast path but the bandwidth estimate is stuck very low → re-probe.
    const out = health.sharing === "me" ? health.local.screen : null;
    const isStuck =
      !!out &&
      out.limitation === "bandwidth" &&
      out.route === "direct" &&
      (health.pingMs ?? Infinity) < 80 &&
      (out.lossPct ?? 0) < 1 &&
      (out.targetKbps ?? Infinity) < 3000;
    stuck.current = isStuck ? stuck.current + 1 : 0;
    if (stuck.current >= STUCK_SAMPLES && now - t.restart > RESTART_COOLDOWN_MS) {
      t.restart = now;
      stuck.current = 0;
      void applyFix("restart", "auto");
    }
  }, [health, enabled, applyFix]);
}
