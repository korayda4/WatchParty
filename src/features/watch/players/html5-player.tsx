"use client";

import { useEffect, useRef } from "react";
import { useLatest } from "@/core/hooks/use-latest";
import type { PlayerProps } from "./contracts";

export function Html5Player({ url, hls, onReady, onLocalChange, onEnded }: PlayerProps & { url: string; hls: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const cb = useLatest({ onReady, onLocalChange, onEnded });

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    let hlsInstance: { destroy(): void } | null = null;
    let cancelled = false;

    const setup = async () => {
      if (hls && !v.canPlayType("application/vnd.apple.mpegurl")) {
        const { default: Hls } = await import("hls.js");
        if (cancelled) return;
        const h = new Hls();
        h.loadSource(url);
        h.attachMedia(v);
        hlsInstance = h;
      } else {
        v.src = url;
      }
      cb.current.onReady({
        getTime: () => v.currentTime,
        isPlaying: () => !v.paused,
        seek: (t) => (v.currentTime = t),
        play: () => void v.play().catch(() => {}),
        pause: () => v.pause(),
      });
    };
    void setup();

    const emit = () => cb.current.onLocalChange({ playing: !v.paused, time: v.currentTime });
    v.addEventListener("play", emit);
    v.addEventListener("pause", emit);
    v.addEventListener("seeked", emit);
    const ended = () => cb.current.onEnded?.();
    v.addEventListener("ended", ended);

    return () => {
      cancelled = true;
      v.removeEventListener("play", emit);
      v.removeEventListener("pause", emit);
      v.removeEventListener("seeked", emit);
      v.removeEventListener("ended", ended);
      hlsInstance?.destroy();
      v.removeAttribute("src");
      v.load();
      cb.current.onReady(null);
    };
  }, [url, hls, cb]);

  return <video ref={ref} controls playsInline className="h-full w-full bg-black" />;
}
