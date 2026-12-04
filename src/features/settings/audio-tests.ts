"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type SinkAudio = HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };

async function routedAudio(stream: MediaStream, sinkId: string) {
  const el = new Audio() as SinkAudio;
  if (sinkId && el.setSinkId) await el.setSinkId(sinkId).catch(() => {});
  el.srcObject = stream;
  await el.play();
  return el;
}

/** Plays a short two-note chime on the selected speaker. */
export function useTestTone(sinkId: string) {
  const [playing, setPlaying] = useState(false);

  const play = useCallback(async () => {
    if (playing) return;
    setPlaying(true);
    const ctx = new AudioContext();
    try {
      const dest = ctx.createMediaStreamDestination();
      const gain = ctx.createGain();
      gain.connect(dest);
      const t0 = ctx.currentTime + 0.05;
      [660, 880].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.value = freq;
        osc.connect(gain);
        osc.start(t0 + i * 0.22);
        osc.stop(t0 + i * 0.22 + 0.2);
      });
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(0.35, t0 + 0.02);
      gain.gain.setValueAtTime(0.35, t0 + 0.4);
      gain.gain.linearRampToValueAtTime(0, t0 + 0.45);
      const el = await routedAudio(dest.stream, sinkId);
      await new Promise((r) => setTimeout(r, 700));
      el.pause();
    } finally {
      void ctx.close();
      setPlaying(false);
    }
  }, [sinkId, playing]);

  return { play, playing };
}

/**
 * Plays your own microphone back on the selected speaker (use headphones). Given the call's
 * `micTrack`, that is your voice as the friend hears it, cleanup included.
 */
export function useMicMonitor(track: MediaStreamTrack | null, sinkId: string) {
  const [on, setOn] = useState(false);
  const el = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!on || !track) return;
    let cancelled = false;
    void routedAudio(new MediaStream([track]), sinkId).then(
      (a) => {
        if (cancelled) a.pause();
        else el.current = a;
      },
      () => setOn(false),
    );
    return () => {
      cancelled = true;
      el.current?.pause();
      el.current = null;
    };
  }, [on, track, sinkId]);

  return { on: on && !!track, toggle: () => setOn((v) => !v) };
}
