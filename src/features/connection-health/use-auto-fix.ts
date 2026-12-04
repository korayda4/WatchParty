"use client";

import { useEffect, useRef } from "react";
import { useLatest } from "@/core/hooks/use-latest";
import type { StreamFix } from "@/features/room/protocol";
import type { FixSource } from "./use-stream-fixes";
import type { HealthState } from "./use-connection-health";

const BUFFER_COOLDOWN_MS = 30_000;
const CPU_COOLDOWN_MS = 20_000;
const RESTART_COOLDOWN_MS = 120_000;
/** Samples (×2 s) a clean, fast link may stay throttled before we re-probe. */
const STUCK_SAMPLES = 5;
/**
 * A camera that is still sending gets this long to step down (or pause) before a
 * screen-share fix runs anyway. Its ladder reacts within seconds; this only guards
 * against a camera that can't relieve the problem.
 */
const CAMERA_YIELD_MS = 20_000;

/** Cameras that are still sending (not paused by the network) and could give way first. */
export type CameraYield = { mine: boolean; friend: boolean };

type Hold = "buffer" | "cpu" | "restart";

/**
 * Reacts to problems on its own, always preferring fixes that keep the
 * picture sharp: more buffer for stutter, a lighter encoder for CPU limits,
 * a fresh bandwidth estimate when it is stuck low on a good link.
 *
 * The camera ranks below the stream: while a camera that competes with the
 * stream is still sending, the fix waits for the camera's ladder to step down
 * first, so the stream never gets worse because of a camera.
 */
export function useAutoFix(opts: {
  health: HealthState;
  enabled: boolean;
  applyFix: (fix: StreamFix, source?: FixSource) => Promise<boolean>;
  cameraYield?: CameraYield;
}) {
  const { health, enabled, applyFix } = opts;
  const last = useRef({ buffer: 0, cpu: 0, restart: 0 });
  const stuck = useRef(0);
  const held = useRef<Record<Hold, number | null>>({ buffer: null, cpu: null, restart: null });
  const yieldRef = useLatest(opts.cameraYield);

  useEffect(() => {
    if (!enabled || health.level === "offline" || health.level === "unknown") return;
    const now = Date.now();
    const t = last.current;
    const h = held.current;
    const cams = yieldRef.current ?? { mine: false, friend: false };
    /** True while a competing camera still has its turn to give way. */
    const waitForCamera = (key: Hold, competing: boolean) => {
      if (!competing) {
        h[key] = null;
        return false;
      }
      h[key] ??= now;
      return now - h[key] < CAMERA_YIELD_MS;
    };

    // Watching the friend's share and it visibly stutters (confirmed, not a blip) → bigger playout buffer.
    // The friend's camera shares that path, so it steps down first.
    const stutter = health.issues.some((x) => x.side === "me" && x.id === "freeze" && x.severity !== "info");
    if (health.sharing === "friend" && stutter && now - t.buffer > BUFFER_COOLDOWN_MS) {
      if (!waitForCamera("buffer", cams.friend)) {
        h.buffer = null;
        t.buffer = now;
        void applyFix("raise-buffer", "auto");
      }
    } else if (!stutter) h.buffer = null;

    // Sharing and the CPU can't keep up → lighter encoding first, resolution last. My camera's encoder goes first.
    const cpuBound = health.sharing === "me" && health.local.cpuStreak >= 3;
    if (cpuBound && now - t.cpu > CPU_COOLDOWN_MS) {
      if (!waitForCamera("cpu", cams.mine)) {
        h.cpu = null;
        t.cpu = now;
        void (async () => {
          for (const fix of ["hardware-codec", "lower-fps", "priority-detail"] as const) {
            if (await applyFix(fix, "auto")) break;
          }
        })();
      }
    } else if (!cpuBound) h.cpu = null;

    // Sharing over a clean, fast path but the bandwidth estimate is stuck very low → re-probe.
    // My camera shares the uplink: it gives way before the share is restarted.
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
      if (!waitForCamera("restart", cams.mine)) {
        h.restart = null;
        t.restart = now;
        stuck.current = 0;
        void applyFix("restart", "auto");
      }
    } else if (!isStuck) h.restart = null;
  }, [health, enabled, applyFix, yieldRef]);
}
