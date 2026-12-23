"use client";

import { useSyncExternalStore } from "react";

export type SoundEffect =
  | "click"
  | "drop"
  | "hit"
  | "wall"
  | "score"
  | "combo"
  | "error"
  | "win"
  | "lose"
  | "tick"
  | "flip"
  | "match"
  | "laser"
  | "explode"
  | "shield"
  // Authentic game-specific physical foley sounds
  | "chessMove"
  | "chessCapture"
  | "poolCue"
  | "poolHit"
  | "poolPocket"
  | "poolRail"
  | "cardSlide"
  | "cardPlace"
  | "soccerKick"
  | "soccerPost"
  | "soccerGoal"
  | "tankFire"
  | "tankBounce"
  | "powerup";

const MUTE_KEY = "wf:game-sound-muted";

let ctx: AudioContext | null = null;
let noiseBuf: AudioBuffer | null = null;
const listeners = new Set<() => void>();

function readMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

let muted = readMuted();

function emit() {
  listeners.forEach((l) => l());
}

export function setGameSoundMuted(next: boolean) {
  muted = next;
  try {
    localStorage.setItem(MUTE_KEY, next ? "1" : "0");
  } catch {
    /* private mode */
  }
  emit();
}

export function useGameSoundMuted(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => muted,
    () => false,
  );
}

function getContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
    } catch {
      return null;
    }
  }
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => {});
  }
  return ctx;
}

function getNoiseBuffer(ac: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ac.sampleRate) return noiseBuf;
  const len = Math.floor(ac.sampleRate * 0.5);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  noiseBuf = buf;
  return buf;
}

function tone(
  ac: AudioContext,
  freq: number,
  duration: number,
  opts: { type?: OscillatorType; gain?: number; delay?: number; endFreq?: number } = {},
) {
  const now = ac.currentTime + (opts.delay ?? 0);
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = opts.type ?? "sine";
  osc.frequency.setValueAtTime(freq, now);
  if (opts.endFreq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, opts.endFreq), now + duration);
  }
  const peak = opts.gain ?? 0.08;
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(peak, now + Math.min(0.006, duration * 0.25));
  g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(g);
  g.connect(ac.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function noiseBurst(
  ac: AudioContext,
  duration: number,
  opts: { filterFreq?: number; filterType?: BiquadFilterType; q?: number; gain?: number; delay?: number } = {},
) {
  const now = ac.currentTime + (opts.delay ?? 0);
  const src = ac.createBufferSource();
  src.buffer = getNoiseBuffer(ac);
  const filter = ac.createBiquadFilter();
  filter.type = opts.filterType ?? "bandpass";
  filter.frequency.setValueAtTime(opts.filterFreq ?? 1200, now);
  filter.Q.setValueAtTime(opts.q ?? 2.2, now);
  const g = ac.createGain();
  const peak = opts.gain ?? 0.12;
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(peak, now + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  src.connect(filter);
  filter.connect(g);
  g.connect(ac.destination);
  src.start(now);
  src.stop(now + duration + 0.02);
}

/**
 * Physical foley & tactile UI sound synth (zero external asset failures).
 */
export function playGameSound(effect: SoundEffect) {
  if (muted) return;
  const ac = getContext();
  if (!ac) return;

  switch (effect) {
    // ---- Classic Wooden Chess Foley ----
    case "chessMove":
      // Hollow wooden tap on board
      noiseBurst(ac, 0.032, { filterFreq: 950, q: 3.5, gain: 0.16 });
      tone(ac, 195, 0.055, { type: "triangle", gain: 0.12, endFreq: 115 });
      tone(ac, 430, 0.025, { type: "sine", gain: 0.05, endFreq: 260 });
      break;
    case "chessCapture":
      // Double wooden clack + firmer board placement
      noiseBurst(ac, 0.028, { filterFreq: 1850, q: 4.0, gain: 0.18 });
      tone(ac, 320, 0.04, { type: "triangle", gain: 0.11, endFreq: 150 });
      noiseBurst(ac, 0.042, { filterFreq: 820, q: 2.8, gain: 0.19, delay: 0.038 });
      tone(ac, 165, 0.075, { type: "triangle", gain: 0.15, endFreq: 85, delay: 0.038 });
      break;

    // ---- Realistic Billiards Foley ----
    case "poolCue":
      // Chalked leather tip strike
      noiseBurst(ac, 0.025, { filterFreq: 1400, q: 2.0, gain: 0.14 });
      tone(ac, 240, 0.045, { type: "sine", gain: 0.13, endFreq: 110 });
      break;
    case "poolHit":
      // Crisp phenolic resin ball-on-ball click!
      noiseBurst(ac, 0.016, { filterFreq: 3800, q: 5.5, gain: 0.22 });
      tone(ac, 2650, 0.022, { type: "sine", gain: 0.09, endFreq: 1950 });
      tone(ac, 1280, 0.018, { type: "triangle", gain: 0.07, endFreq: 860 });
      break;
    case "poolRail":
      // Dull rubber cushion bounce
      noiseBurst(ac, 0.035, { filterFreq: 340, filterType: "lowpass", q: 1.2, gain: 0.13 });
      tone(ac, 125, 0.055, { type: "sine", gain: 0.11, endFreq: 75 });
      break;
    case "poolPocket":
      // Ball dropping into leather/plastic pocket
      tone(ac, 150, 0.08, { type: "sine", gain: 0.12, endFreq: 68 });
      noiseBurst(ac, 0.06, { filterFreq: 420, filterType: "lowpass", gain: 0.1, delay: 0.045 });
      tone(ac, 110, 0.09, { type: "triangle", gain: 0.09, endFreq: 60, delay: 0.075 });
      break;

    // ---- Tactile Playing Card Foley ----
    case "cardSlide":
      noiseBurst(ac, 0.075, { filterFreq: 2400, filterType: "bandpass", q: 1.4, gain: 0.08 });
      break;
    case "cardPlace":
      noiseBurst(ac, 0.045, { filterFreq: 1650, filterType: "bandpass", q: 1.8, gain: 0.11 });
      tone(ac, 280, 0.035, { type: "sine", gain: 0.045, endFreq: 160 });
      break;

    // ---- Stadium Soccer Foley ----
    case "soccerKick":
      // Deep pressurized leather ball thump
      tone(ac, 135, 0.095, { type: "sine", gain: 0.2, endFreq: 48 });
      noiseBurst(ac, 0.04, { filterFreq: 680, filterType: "lowpass", gain: 0.14 });
      break;
    case "soccerPost":
      tone(ac, 620, 0.16, { type: "triangle", gain: 0.11, endFreq: 540 });
      noiseBurst(ac, 0.03, { filterFreq: 2200, q: 4, gain: 0.08 });
      break;
    case "soccerGoal":
      // Crisp referee whistle trill + warm stadium roar swell
      tone(ac, 2750, 0.14, { type: "sine", gain: 0.065, endFreq: 2680 });
      tone(ac, 2820, 0.24, { type: "sine", gain: 0.065, delay: 0.16, endFreq: 2640 });
      noiseBurst(ac, 0.42, { filterFreq: 900, filterType: "bandpass", q: 0.9, gain: 0.09, delay: 0.08 });
      break;

    // ---- Tank & Action Foley ----
    case "tankFire":
      tone(ac, 155, 0.11, { type: "sawtooth", gain: 0.11, endFreq: 46 });
      noiseBurst(ac, 0.08, { filterFreq: 520, filterType: "lowpass", gain: 0.15 });
      break;
    case "tankBounce":
      tone(ac, 1480, 0.08, { type: "triangle", gain: 0.075, endFreq: 920 });
      break;
    case "powerup":
      tone(ac, 480, 0.08, { type: "triangle", gain: 0.07, endFreq: 660 });
      tone(ac, 660, 0.12, { type: "sine", gain: 0.08, delay: 0.065, endFreq: 980 });
      break;

    // ---- General Crisp UI & Arcade ----
    case "click":
      tone(ac, 520, 0.04, { type: "triangle", gain: 0.05, endFreq: 390 });
      break;
    case "drop":
      tone(ac, 300, 0.09, { type: "sine", gain: 0.08, endFreq: 145 });
      break;
    case "hit":
      noiseBurst(ac, 0.03, { filterFreq: 1600, q: 2.5, gain: 0.12 });
      tone(ac, 360, 0.06, { type: "triangle", gain: 0.08, endFreq: 170 });
      break;
    case "wall":
      noiseBurst(ac, 0.022, { filterFreq: 900, q: 2.0, gain: 0.08 });
      tone(ac, 230, 0.04, { type: "sine", gain: 0.06, endFreq: 150 });
      break;
    case "flip":
      noiseBurst(ac, 0.05, { filterFreq: 1900, q: 1.6, gain: 0.08 });
      break;
    case "match":
      tone(ac, 523.25, 0.09, { type: "triangle", gain: 0.075 });
      tone(ac, 659.25, 0.12, { type: "triangle", gain: 0.075, delay: 0.065 });
      break;
    case "score":
      tone(ac, 587.33, 0.1, { type: "triangle", gain: 0.08 });
      tone(ac, 880, 0.16, { type: "sine", gain: 0.08, delay: 0.075 });
      break;
    case "combo":
      tone(ac, 523.25, 0.08, { type: "triangle", gain: 0.075 });
      tone(ac, 659.25, 0.08, { type: "triangle", gain: 0.075, delay: 0.055 });
      tone(ac, 783.99, 0.14, { type: "sine", gain: 0.085, delay: 0.11 });
      break;
    case "error":
      tone(ac, 195, 0.11, { type: "sawtooth", gain: 0.055, endFreq: 125 });
      break;
    case "tick":
      tone(ac, 680, 0.035, { type: "sine", gain: 0.04 });
      break;
    case "laser":
      tone(ac, 760, 0.06, { type: "triangle", gain: 0.045, endFreq: 310 });
      break;
    case "explode":
      noiseBurst(ac, 0.24, { filterFreq: 320, filterType: "lowpass", gain: 0.2 });
      tone(ac, 120, 0.22, { type: "sawtooth", gain: 0.09, endFreq: 36 });
      break;
    case "shield":
      tone(ac, 360, 0.13, { type: "sine", gain: 0.065, endFreq: 680 });
      break;
    case "win":
      tone(ac, 523.25, 0.11, { type: "triangle", gain: 0.085 });
      tone(ac, 659.25, 0.11, { type: "triangle", gain: 0.085, delay: 0.085 });
      tone(ac, 783.99, 0.13, { type: "triangle", gain: 0.085, delay: 0.17 });
      tone(ac, 1046.5, 0.26, { type: "sine", gain: 0.095, delay: 0.255 });
      break;
    case "lose":
      tone(ac, 392, 0.13, { type: "triangle", gain: 0.075 });
      tone(ac, 349.23, 0.13, { type: "triangle", gain: 0.075, delay: 0.11 });
      tone(ac, 293.66, 0.24, { type: "sine", gain: 0.075, delay: 0.22 });
      break;
  }
}
