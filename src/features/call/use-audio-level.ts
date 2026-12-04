"use client";

import { useEffect, useState } from "react";
import { resumeOnGesture } from "./voice-processing/resume-on-gesture";

/** 0..1 loudness of an audio track, sampled ~12×/s. */
export function useAudioLevel(track: MediaStreamTrack | null | undefined) {
  const [level, setLevel] = useState(0);

  useEffect(() => {
    if (!track || track.readyState === "ended") return;
    const ctx = new AudioContext();
    // Made before any click (a reload straight into the room), the meter would read 0 until resumed.
    const stopResume = resumeOnGesture(ctx);
    const src = ctx.createMediaStreamSource(new MediaStream([track]));
    const analyser = Object.assign(ctx.createAnalyser(), { fftSize: 512 });
    src.connect(analyser);
    const buf = new Uint8Array(analyser.fftSize);

    const id = setInterval(() => {
      if (!track.enabled) return setLevel(0);
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += ((v - 128) / 128) ** 2;
      setLevel(Math.min(1, Math.sqrt(sum / buf.length) * 4));
    }, 80);

    return () => {
      clearInterval(id);
      stopResume();
      src.disconnect();
      void ctx.close();
      setLevel(0);
    };
  }, [track]);

  return level;
}

export const isSpeaking = (level: number) => level > 0.08;
