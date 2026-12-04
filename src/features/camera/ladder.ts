/**
 * Camera quality ladder: how much of the connection the camera may use.
 *
 * The room's priorities are: shared screen (picture + smoothness) > voice >
 * camera > chat. The screen share runs at a fixed rate and every media kind has
 * its own RTCPeerConnection (its own congestion controller), so the browser
 * cannot arbitrate between them. This module does it in the app: every couple
 * of seconds it reads everyone's health and moves the camera along a ladder of
 * steps, all applied through RTCRtpSender parameters (no renegotiation).
 *
 * Down fast (one step per trouble sample, two when it is severe), up slowly
 * (one step after a long clean period, longer the more often a step up failed).
 *
 * Pure and dependency-free (type imports only), so it can be tested in isolation.
 */
import type { MediaStats, SendQuality } from "@/core/realtime/contracts";
import type { HealthReport } from "@/features/room/protocol";

export type CameraStep = {
  label: string;
  /** Short side of the picture sent, in pixels (720 = 1280×720 for a 16:9 camera). */
  height: number;
  fps: number;
  kbps: number;
};

/** Best first; the index is the level. One past the end means paused. */
export const CAMERA_LADDER: readonly CameraStep[] = [
  { label: "720p", height: 720, fps: 30, kbps: 1400 },
  { label: "540p", height: 540, fps: 24, kbps: 750 },
  { label: "360p", height: 360, fps: 20, kbps: 400 },
  { label: "240p", height: 240, fps: 15, kbps: 200 },
  { label: "180p", height: 180, fps: 10, kbps: 100 },
];

export const PAUSED = CAMERA_LADDER.length;
/** Best level while either person shares their screen: the stream owns the connection. */
export const SHARE_CAP = 2;
/** Without a share the camera starts one step below the top and earns the top after a clean period. */
const START_LEVEL = 1;
/** Frame-rate ceiling while this side's encoder is also encoding a screen share. */
export const SHARER_MAX_FPS = 15;

/** Best level allowed right now. */
export const capFor = (sharing: "me" | "friend" | null) => (sharing ? SHARE_CAP : 0);

export const levelLabel = (level: number) => (level >= PAUSED ? "Duraklatıldı" : CAMERA_LADDER[level].label);

/**
 * Sender parameters for a level. `shortSide` is the captured picture's short side
 * (720 for a 1280×720 webcam, also for a phone held upright).
 */
export function sendQualityFor(level: number, shortSide: number | null, sharingMe: boolean): SendQuality {
  const step = CAMERA_LADDER[Math.min(level, PAUSED - 1)];
  const scale = shortSide && shortSide > step.height ? shortSide / step.height : 1;
  return {
    maxBitrateKbps: step.kbps,
    maxFramerate: sharingMe ? Math.min(step.fps, SHARER_MAX_FPS) : step.fps,
    // Camera: give up resolution and frame rate together, smoothly.
    degradation: "balanced",
    priority: "very-low",
    scaleResolutionDownBy: Math.round(scale * 100) / 100,
    active: level < PAUSED,
  };
}

// ---------------------------------------------------------------------------
// Signals → severity
// ---------------------------------------------------------------------------

/** 0 clean, 1 mild (confirm before acting), 2 bad (act now), 3 critical (act twice as hard). */
export type Severity = 0 | 1 | 2 | 3;

export type Assessment = {
  severity: Severity;
  /** Was there anything to judge by? Without data the ladder holds still. */
  known: boolean;
  /** Short codes of what fired, for debugging and the troubleshooter. */
  reasons: string[];
};

export type CameraSignals = {
  /** Who shares the screen right now. */
  sharing: "me" | "friend" | null;
  /** My camera as it leaves (null while paused or before its session is up). */
  camOut: MediaStats | null;
  /** Bit rate the current step aims for. */
  stepKbps: number;
  /** Since the step last changed or the session started: the camera's own estimate needs a moment to ramp. */
  sinceChangeMs: number;
  /** My screen share as it leaves (only while I share). */
  screenOut: MediaStats | null;
  /** The friend's latest report (the receiver of my camera); null when missing or stale. */
  remote: HealthReport | null;
  /** Freezes I saw in the friend's share over the last few seconds. */
  localFreezes: number;
  /** Queueing delay on the path: current ping minus the lowest ping of the last minute. */
  rttGrowthMs: number | null;
};

/** The camera's own bandwidth estimate is ignored while it ramps up after a change. */
export const WARMUP_MS = 8000;

type Tiers = readonly [mild: number, bad: number, critical: number];
const SCREEN_LOSS: Tiers = [2, 5, 15];
const CAM_LOSS: Tiers = [5, 12, 25]; // noisier: few packets per report at low rates
const VOICE_LOSS: Tiers = [4, 10, Infinity];
const VOICE_JITTER: Tiers = [60, 120, Infinity];
const RTT_GROWTH: Tiers = [200, 500, Infinity];

const tier = (v: number | null | undefined, t: Tiers): Severity => {
  if (v === null || v === undefined || !Number.isFinite(v)) return 0;
  return v >= t[2] ? 3 : v >= t[1] ? 2 : v >= t[0] ? 1 : 0;
};

/**
 * Everything that says the camera should give way, scored. Only signals the
 * camera can actually relieve count: the camera's own path, my share (same
 * uplink), the friend's view of my share, my voice as the friend hears it, and
 * queueing delay. The friend's camera is the friend's to steer (they read my report).
 */
export function assess(s: CameraSignals): Assessment {
  let severity: Severity = 0;
  const reasons: string[] = [];
  const hit = (sev: Severity, reason: string) => {
    if (sev === 0) return;
    if (sev > severity) severity = sev;
    reasons.push(`${reason}:${sev}`);
  };

  // 1. The camera's own path.
  const cam = s.camOut;
  if (cam) {
    hit(tier(cam.lossPct, CAM_LOSS), "cam-loss");
    if (cam.limitation === "cpu") hit(1, "cam-cpu");
    if (s.sinceChangeMs >= WARMUP_MS && cam.limitation === "bandwidth" && cam.availableOutKbps !== null) {
      const ratio = cam.availableOutKbps / Math.max(1, s.stepKbps);
      hit(ratio < 0.35 ? 2 : ratio < 0.7 ? 1 : 0, "cam-bwe");
    }
  }

  // 2. My screen share rides the same uplink (and the same CPU).
  const out = s.sharing === "me" ? s.screenOut : null;
  if (out) {
    // The stream's encoder had to give up resolution or frames for bandwidth: the camera goes first.
    if (out.limitation === "bandwidth") hit(2, "screen-bandwidth");
    if (out.limitation === "cpu") {
      const slowed = out.fps !== null && out.sourceFps !== null && out.sourceFps >= 20 && out.fps < out.sourceFps * 0.8;
      hit(slowed ? 2 : 1, "screen-cpu");
    }
    hit(tier(out.lossPct, SCREEN_LOSS), "screen-loss");
  }

  // 3. The friend: how my share and my voice arrive there.
  const r = s.remote;
  if (r) {
    if (s.sharing === "me") {
      const f = r.recentFreezes;
      hit(f >= 4 ? 3 : f >= 2 ? 2 : f >= 1 ? 1 : 0, "viewer-freeze");
      const seen = r.screen;
      if (seen) {
        hit(tier(seen.lossPct, SCREEN_LOSS), "viewer-loss");
        const sent = out?.fps ?? null;
        if (sent !== null && sent >= 20 && seen.fps !== null && seen.fps < sent * 0.7) hit(1, "viewer-fps");
        if (seen.droppedPct !== null && seen.droppedPct > 20) hit(1, "viewer-dropped");
      }
    } else if (s.sharing === "friend" && r.cpuStreak >= 3) {
      // Their encoder is short of CPU; decoding my camera is part of their load.
      hit(1, "sharer-cpu");
    }
    // My voice as the friend hears it travels my uplink, like my camera. Voice beats camera.
    hit(tier(r.voice?.lossPct, VOICE_LOSS), "voice-loss");
    hit(tier(r.voice?.jitterMs, VOICE_JITTER), "voice-jitter");
  }

  // 4. My view of the friend's share stutters: my camera may be costing CPU or Wi-Fi airtime.
  if (s.sharing === "friend" && s.localFreezes >= 2) hit(1, "local-freeze");

  // 5. Queueing delay. While the friend shares, their stream fills the queue, not my camera: one tier lighter.
  const rtt = tier(s.rttGrowthMs, RTT_GROWTH);
  hit((s.sharing === "friend" ? Math.max(0, rtt - 1) : rtt) as Severity, "rtt-growth");

  return { severity, known: !!cam || !!r || !!out, reasons };
}

// ---------------------------------------------------------------------------
// The ladder state machine
// ---------------------------------------------------------------------------

/** Clean time needed before one step up (× backoff). */
export const UP_MS = 24_000;
/** Clean time needed before a paused camera comes back (× backoff). */
export const RESUME_MS = 46_000;
/** After a step up, trouble within this window means the step caused it. */
export const PROBATION_MS = 16_000;
/** After a step down, give the change time to show before the next one (stats and reports lag). */
export const DOWN_HOLD_MS = 5_000;
/** Critical trouble may step again sooner. */
export const CRITICAL_HOLD_MS = 3_000;
/** Mild trouble must show in this many samples in a row. */
export const MILD_CONFIRM = 2;
export const MAX_BACKOFF = 8;

export type LadderEvent = "cap" | "down" | "up" | "revert" | null;

export class CameraLadder {
  level: number;
  cap: number;
  /** Multiplies the clean time needed to step up; doubles after a failed step up. */
  backoff = 1;
  lastChangeAt: number;
  private lastDownAt = Number.NEGATIVE_INFINITY;
  private cleanSince: number | null = null;
  private mildStreak = 0;
  private probeAt: number | null = null;

  constructor(cap: number, now: number) {
    this.cap = cap;
    this.level = Math.max(cap, START_LEVEL);
    this.lastChangeAt = now;
  }

  get paused() {
    return this.level >= PAUSED;
  }

  /** Feed one sample. Returns what changed (null: nothing). */
  update(a: Assessment, cap: number, now: number): LadderEvent {
    let event: LadderEvent = null;

    if (cap !== this.cap) {
      const tighter = cap > this.cap;
      this.cap = cap;
      if (tighter) {
        // A share started: the stream gets the room at once; earning steps back starts over.
        this.cleanSince = null;
        this.probeAt = null;
        if (this.level < cap) {
          this.set(cap, now);
          event = "cap";
        }
      }
    }

    if (!a.known) return event;

    if (a.severity === 0) {
      this.mildStreak = 0;
      this.cleanSince ??= now;
      if (this.probeAt !== null && now - this.probeAt >= PROBATION_MS) {
        // The last step up held: trust the link a little more.
        this.probeAt = null;
        this.backoff = Math.max(1, this.backoff / 2);
      }
      const need = (this.paused ? RESUME_MS : UP_MS) * this.backoff;
      if (this.level > this.cap && now - this.cleanSince >= need) {
        this.set(this.level - 1, now);
        this.probeAt = now;
        this.cleanSince = now;
        return "up";
      }
      return event;
    }

    this.cleanSince = null;

    if (this.probeAt !== null && now - this.probeAt < PROBATION_MS) {
      // The step up caused this: go straight back, and wait longer before the next try.
      this.probeAt = null;
      this.backoff = Math.min(MAX_BACKOFF, this.backoff * 2);
      this.down(a.severity === 3 ? 2 : 1, now);
      return "revert";
    }
    this.probeAt = null;

    if (this.paused) return event;
    const sinceDown = now - this.lastDownAt;
    if (a.severity === 3 && sinceDown >= CRITICAL_HOLD_MS) {
      this.down(2, now);
      return "down";
    }
    if (sinceDown < DOWN_HOLD_MS) return event; // the last step hasn't had time to show yet
    if (a.severity >= 2) {
      this.down(1, now);
      return "down";
    }
    this.mildStreak += 1;
    if (this.mildStreak >= MILD_CONFIRM) {
      this.down(1, now);
      return "down";
    }
    return event;
  }

  private down(steps: number, now: number) {
    this.set(Math.min(PAUSED, this.level + steps), now);
    this.lastDownAt = now;
  }

  private set(level: number, now: number) {
    this.level = level;
    this.lastChangeAt = now;
    this.mildStreak = 0;
  }
}

/** Lowest ping over a sliding window: queueing delay is how far the current ping sits above it. */
export class RttBaseline {
  private samples: number[] = [];
  private readonly size: number;

  constructor(size = 30) {
    this.size = size;
  }

  /** Add a sample; returns the growth over the window's minimum (null while unknown). */
  push(rtt: number | null): number | null {
    if (rtt === null || !Number.isFinite(rtt) || rtt < 0) return null;
    this.samples.push(rtt);
    if (this.samples.length > this.size) this.samples.shift();
    // Needs a few samples before the minimum means anything.
    if (this.samples.length < 3) return null;
    return rtt - Math.min(...this.samples);
  }

  reset() {
    this.samples = [];
  }
}
