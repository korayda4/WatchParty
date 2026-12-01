"use client";

import { useEffect, useState } from "react";
import { useLatest } from "@/core/hooks/use-latest";
import type { MediaStats, MessageBus } from "@/core/realtime/contracts";
import type { HealthReport, RoomMessage } from "@/features/room/protocol";
import { evaluate, type Health } from "./evaluate";

const SAMPLE_MS = 2000;
/** Freezes are summed over this many recent samples. */
const FREEZE_WINDOW = 3;

export type HealthState = Health & {
  pingMs: number | null;
  sharing: "me" | "friend" | null;
  local: HealthReport;
  remote: HealthReport | null;
};

const EMPTY_REPORT: HealthReport = { voice: null, screen: null, recentFreezes: 0, cpuStreak: 0 };
const OFFLINE: HealthState = {
  level: "offline",
  issues: [],
  headline: "Arkadaşın bağlı değil",
  pingMs: null,
  sharing: null,
  local: EMPTY_REPORT,
  remote: null,
};

const MEASURING: HealthState = { ...OFFLINE, level: "unknown", headline: "Bağlantı ölçülüyor" };

const n = (v: unknown, min = 0, max = 1e7) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : null);

function sanitizeStats(x: unknown): MediaStats | null {
  if (!x || typeof x !== "object") return null;
  const s = x as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 80) : null);
  const limitation = ["none", "cpu", "bandwidth", "other"].includes(s.limitation as string) ? (s.limitation as MediaStats["limitation"]) : null;
  return {
    direction: s.direction === "out" ? "out" : "in",
    rttMs: n(s.rttMs),
    route: s.route === "relay" ? "relay" : s.route === "direct" ? "direct" : null,
    availableOutKbps: n(s.availableOutKbps),
    codec: str(s.codec),
    width: n(s.width, 0, 10_000),
    height: n(s.height, 0, 10_000),
    fps: n(s.fps, 0, 1000),
    kbps: n(s.kbps),
    sourceWidth: n(s.sourceWidth, 0, 10_000),
    sourceHeight: n(s.sourceHeight, 0, 10_000),
    sourceFps: n(s.sourceFps, 0, 1000),
    targetKbps: n(s.targetKbps),
    limitation,
    hardware: typeof s.hardware === "boolean" ? s.hardware : null,
    implementation: str(s.implementation),
    lossPct: n(s.lossPct, 0, 100),
    jitterMs: n(s.jitterMs),
    bufferMs: n(s.bufferMs),
    freezes: n(s.freezes, 0, 1000) ?? 0,
    droppedPct: n(s.droppedPct, 0, 100),
    audioKbps: n(s.audioKbps),
  };
}

function sanitizeReport(x: unknown): HealthReport | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Record<string, unknown>;
  return {
    voice: sanitizeStats(r.voice),
    screen: sanitizeStats(r.screen),
    recentFreezes: n(r.recentFreezes, 0, 1000) ?? 0,
    cpuStreak: n(r.cpuStreak, 0, 1000) ?? 0,
  };
}

/**
 * Samples the voice and screen sessions every couple of seconds, swaps reports
 * with the friend, and turns both views into one verdict with concrete issues.
 */
export function useConnectionHealth(opts: {
  bus: MessageBus<RoomMessage>;
  connected: boolean;
  pingMs: number | null;
  sharing: "me" | "friend" | null;
  getVoiceStats: () => Promise<MediaStats | null>;
  getScreenStats: () => Promise<MediaStats | null>;
}): HealthState {
  const latest = useLatest(opts);
  const [state, setState] = useState<HealthState>(OFFLINE);
  const { connected, bus } = opts;

  useEffect(() => {
    if (!connected) return;
    let alive = true;
    let remote: HealthReport | null = null;
    const freezes: number[] = [];
    let cpuStreak = 0;

    const off = bus.on("health", (m) => {
      remote = sanitizeReport(m.report);
    });

    const tick = async () => {
      const o = latest.current;
      const [voice, screen] = await Promise.all([
        o.getVoiceStats().catch(() => null),
        o.getScreenStats().catch(() => null),
      ]);
      if (!alive) return;

      freezes.push(o.sharing === "friend" ? (screen?.freezes ?? 0) : 0);
      if (freezes.length > FREEZE_WINDOW) freezes.shift();
      cpuStreak = o.sharing === "me" && screen?.limitation === "cpu" ? cpuStreak + 1 : 0;

      const local: HealthReport = { voice, screen, recentFreezes: freezes.reduce((a, b) => a + b, 0), cpuStreak };
      o.bus.send({ t: "health", report: local });
      const health = evaluate({ connected: true, pingMs: o.pingMs, sharing: o.sharing, local, remote });
      setState({ ...health, pingMs: o.pingMs, sharing: o.sharing, local, remote });
    };

    void tick();
    const id = setInterval(() => void tick(), SAMPLE_MS);
    return () => {
      alive = false;
      clearInterval(id);
      off();
    };
  }, [connected, bus, latest]);

  if (!connected) return OFFLINE;
  return state === OFFLINE ? MEASURING : state;
}
