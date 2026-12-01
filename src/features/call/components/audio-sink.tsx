"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/core/ui/button";
import { SpeakerHigh } from "@/core/ui/icons";
import { useSinkId } from "@/features/settings/audio-output";
import { useMediaPrefs } from "@/features/settings/media-prefs";

/**
 * The single place a remote stream's audio is played.
 * - follows the chosen speaker (setSinkId) and a volume
 * - optional delay line (Web Audio) to re-align audio that runs ahead of video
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
  /** Omit for a direct path (lowest latency). */
  delayMs?: number;
  unlockLabel?: string;
}) {
  const ref = useRef<HTMLAudioElement>(null);
  const delayNode = useRef<DelayNode | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const [blocked, setBlocked] = useState(false);
  const { speakerId } = useMediaPrefs();
  useSinkId(ref, speakerId);
  const useDelayLine = delayMs !== undefined;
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
    if (ref.current) ref.current.volume = Math.min(1, Math.max(0, volume));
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
          className="fixed bottom-4 left-1/2 z-40 -translate-x-1/2 shadow-float"
          onClick={() => void ref.current?.play().then(() => setBlocked(false), () => {})}
        >
          <SpeakerHigh /> {unlockLabel}
        </Button>
      )}
    </>
  );
}
