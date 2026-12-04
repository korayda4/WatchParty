"use client";

import { useEffect, useState } from "react";
import { useLatest } from "@/core/hooks/use-latest";
import type { MediaStats, MessageBus } from "@/core/realtime/contracts";
import type { CameraReport, HealthReport, RoomMessage } from "@/features/room/protocol";
import { calm, evaluate, type Health } from "./evaluate";

const SAMPLE_MS = 2000;
/** Freezes are summed over this many recent samples. */
const FREEZE_WINDOW = 3;
/** A problem must show up in this many samples in a row before anyone is told about it. */
const CONFIRM_SAMPLES = 2;
/** Below this many received frames per second the picture is paused or static, so "freezes" mean nothing. */
const MOVING_FPS = 12;

export type HealthState = Health & {
  pingMs: number | null;
  sharing: "me" | "friend" | null;
  local: HealthReport;
  remote: HealthReport | null;
  /** When the friend's latest report arrived (ms epoch); null before the first one. */
  remoteAt: number | null;
};

const EMPTY_REPORT: HealthReport = { voice: null, screen: null, recentFreezes: 0, cpuStreak: 0, pingMs: null, camera: null };
const OFFLINE: HealthState = {
  level: "offline",
  issues: [],
  headline: "Arkadaşın bağlı değil",
  pingMs: null,
  sharing: null,
  local: EMPTY_REPORT,
  remote: null,
  remoteAt: null,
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

function sanitizeCamera(x: unknown): CameraReport | null {
  if (!x || typeof x !== "object") return null;
  const c = x as Record<string, unknown>;
  const o = c.out && typeof c.out === "object" ? (c.out as Record<string, unknown>) : null;
  return {
    out: o ? { level: Math.round(n(o.level, 0, 10) ?? 0), paused: o.paused === true, stats: sanitizeStats(o.stats) } : null,
    in: sanitizeStats(c.in),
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
    pingMs: n(r.pingMs, 0, 60_000),
    camera: sanitizeCamera(r.camera),
  };
}

/**
 * Samples the voice, screen and camera sessions every couple of seconds, swaps
 * reports with the friend, and turns both views into one verdict with concrete
 * issues. Cameras are reported (each side's ladder reads the other's report) but
 * never judged: camera trouble can't raise a warning.
 */
export function useConnectionHealth(opts: {
  bus: MessageBus<RoomMessage>;
  connected: boolean;
  pingMs: number | null;
  sharing: "me" | "friend" | null;
  getVoiceStats: () => Promise<MediaStats | null>;
  getScreenStats: () => Promise<MediaStats | null>;
  getCameraReport?: () => Promise<CameraReport | null>;
}): HealthState {
  const latest = useLatest(opts);
  const [state, setState] = useState<HealthState>(OFFLINE);
  const { connected, bus } = opts;

  useEffect(() => {
    if (!connected) return;
    let alive = true;
    let remote: HealthReport | null = null;
    let remoteAt: number | null = null;
    const freezes: number[] = [];
    let cpuStreak = 0;
    let troubleStreak = 0;
    let wasVisible = document.visibilityState === "visible";

    const off = bus.on("health", (m) => {
      remote = sanitizeReport(m.report);
      remoteAt = Date.now();
    });

    const tick = async () => {
      const o = latest.current;
      const [voice, screen, camera] = await Promise.all([
        o.getVoiceStats().catch(() => null),
        o.getScreenStats().catch(() => null),
        o.getCameraReport?.().catch(() => null) ?? null,
      ]);
      if (!alive) return;

      // Freezes only count while this tab is on screen for the whole interval and the picture is moving.
      // A hidden or covered window stops painting video, and Chrome then reports every gap as a freeze.
      const visible = document.visibilityState === "visible";
      const seen = visible && wasVisible;
      wasVisible = visible;
      const moving = (screen?.fps ?? 0) >= MOVING_FPS;
      freezes.push(o.sharing === "friend" && seen && moving ? (screen?.freezes ?? 0) : 0);
      const shownScreen = screen && !seen ? { ...screen, droppedPct: null } : screen;
      if (freezes.length > FREEZE_WINDOW) freezes.shift();
      cpuStreak = o.sharing === "me" && screen?.limitation === "cpu" ? cpuStreak + 1 : 0;

      const local: HealthReport = {
        voice,
        screen: shownScreen,
        recentFreezes: freezes.reduce((a, b) => a + b, 0),
        cpuStreak,
        pingMs: o.pingMs,
        camera,
      };
      o.bus.send({ t: "health", report: local });
      const raw = evaluate({ connected: true, pingMs: o.pingMs, sharing: o.sharing, local, remote });
      // One bad sample is a blip, not a problem: only a lasting one changes the indicator.
      troubleStreak = raw.level === "fair" || raw.level === "poor" ? troubleStreak + 1 : 0;
      const health = troubleStreak > 0 && troubleStreak < CONFIRM_SAMPLES ? calm(raw) : raw;
      setState({ ...health, pingMs: o.pingMs, sharing: o.sharing, local, remote, remoteAt });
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
