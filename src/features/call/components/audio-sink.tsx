"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/core/ui/button";
import { SpeakerHigh } from "@/core/ui/icons";
import { useSinkId } from "@/features/settings/audio-output";
import { useMediaPrefs } from "@/features/settings/media-prefs";

/** Volume glides instead of jumping (no clicks when the film is lowered under speech). */
const FADE_DOWN_MS = 150;
const FADE_UP_MS = 450;
const FADE_STEP_MS = 16;

/**
 * The single place a remote stream's audio is played.
 * - follows the chosen speaker (setSinkId) and a volume, faded smoothly
 * - plays the WebRTC track directly, which keeps it in the echo canceller's
 *   reference; a Web Audio delay line is used only when a delay is set,
 *   to re-align audio that runs ahead of video
 * - if the browser blocks autoplay, the next tap anywhere unlocks it
 */
export function AudioSink({
  stream,
  volume,
  delayMs,
  unlockLabel = "Sesi aç",
}: {
  stream: MediaStream | null;
  volume: number;
  /** Omit or 0 for the direct path (lowest latency, best echo cancellation). */
  delayMs?: number;
  unlockLabel?: string;
}) {
  const ref = useRef<HTMLAudioElement>(null);
  const delayNode = useRef<DelayNode | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const [blocked, setBlocked] = useState(false);
  const { speakerId } = useMediaPrefs();
  useSinkId(ref, speakerId);
  const useDelayLine = (delayMs ?? 0) > 0;
  const audioTrack = stream?.getAudioTracks()[0] ?? null;

  // Wire the stream → (delay) → <audio>.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!stream || !audioTrack) {
      el.srcObject = null;
      return;
    }

    let ctx: AudioContext | null = null;
    if (useDelayLine) {
      ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(new MediaStream([audioTrack]));
      const delay = ctx.createDelay(3);
      const dest = ctx.createMediaStreamDestination();
      src.connect(delay).connect(dest);
      delayNode.current = delay;
      ctxRef.current = ctx;
      el.srcObject = dest.stream;
    } else {
      el.srcObject = stream;
    }

    const tryPlay = () =>
      Promise.all([el.play(), ctx?.resume()]).then(
        () => setBlocked(false),
        () => setBlocked(true),
      );
    void tryPlay();

    // Any user gesture unlocks autoplay.
    const unlock = () => void tryPlay();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      delayNode.current = null;
      ctxRef.current = null;
      void ctx?.close();
    };
  }, [stream, audioTrack, useDelayLine]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const target = Math.min(1, Math.max(0, volume));
    const from = el.volume;
    if (Math.abs(target - from) < 0.01) {
      el.volume = target;
      return;
    }
    // A timer rather than animation frames: it keeps running when the tab is in the background.
    const duration = target < from ? FADE_DOWN_MS : FADE_UP_MS;
    const start = performance.now();
    const id = setInterval(() => {
      const k = Math.min(1, (performance.now() - start) / duration);
      el.volume = from + (target - from) * k;
      if (k >= 1) clearInterval(id);
    }, FADE_STEP_MS);
    return () => clearInterval(id);
  }, [volume]);

  useEffect(() => {
    const d = delayNode.current;
    const ctx = ctxRef.current;
    if (d && ctx) d.delayTime.setTargetAtTime(Math.min(3, Math.max(0, (delayMs ?? 0) / 1000)), ctx.currentTime, 0.05);
  }, [delayMs, stream, audioTrack]);

  return (
    <>
      <audio ref={ref} autoPlay className="hidden" />
      {blocked && audioTrack && (
        <Button
          variant="primary"
          size="lg"
          className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 z-40 -translate-x-1/2 shadow-float"
          onClick={() => void ref.current?.play().then(() => setBlocked(false), () => {})}
        >
          <SpeakerHigh /> {unlockLabel}
        </Button>
      )}
    </>
  );
}
