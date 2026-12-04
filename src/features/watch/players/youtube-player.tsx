"use client";

import { useEffect, useRef } from "react";
import { useLatest } from "@/core/hooks/use-latest";
import type { PlayerProps } from "./contracts";

type YTPlayer = {
  getCurrentTime(): number;
  getPlayerState(): number;
  seekTo(t: number, allowSeekAhead: boolean): void;
  playVideo(): void;
  pauseVideo(): void;
  destroy(): void;
};

type YTNamespace = {
  Player: new (
    el: HTMLElement,
    opts: {
      videoId: string;
      width?: string;
      height?: string;
      playerVars?: Record<string, number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (e: { data: number }) => void;
      };
    },
  ) => YTPlayer;
};

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const ENDED = 0;
const PLAYING = 1;
const PAUSED = 2;

let apiPromise: Promise<YTNamespace> | null = null;
function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiPromise ??= new Promise((resolve) => {
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!);
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(s);
  });
  return apiPromise;
}

export function YouTubePlayer({ videoId, onReady, onLocalChange, onEnded }: PlayerProps & { videoId: string }) {
  const host = useRef<HTMLDivElement>(null);
  const cb = useLatest({ onReady, onLocalChange, onEnded });

  useEffect(() => {
    let player: YTPlayer | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let cancelled = false;
    // YT replaces its mount node, so give it a node React doesn't own.
    const mount = document.createElement("div");
    host.current?.appendChild(mount);

    void loadYouTubeApi().then((YT) => {
      if (cancelled) return;
      const isPlaying = () => player?.getPlayerState() === PLAYING;
      const emit = () => cb.current.onLocalChange({ playing: isPlaying(), time: player!.getCurrentTime() });

      player = new YT.Player(mount, {
        videoId,
        width: "100%",
        height: "100%",
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
        events: {
          onReady: () => {
            cb.current.onReady({
              getTime: () => player!.getCurrentTime(),
              isPlaying,
              seek: (t) => player!.seekTo(t, true),
              play: () => player!.playVideo(),
              pause: () => player!.pauseVideo(),
            });
            // YouTube has no "seeked" event: detect jumps by polling.
            let last = { time: player!.getCurrentTime(), at: performance.now() };
            poll = setInterval(() => {
              const now = performance.now();
              const t = player!.getCurrentTime();
              const expected = isPlaying() ? last.time + (now - last.at) / 1000 : last.time;
              if (Math.abs(t - expected) > 1.5) emit();
              last = { time: t, at: now };
            }, 1000);
          },
          onStateChange: (e) => {
            if (e.data === PLAYING || e.data === PAUSED) emit();
            else if (e.data === ENDED) cb.current.onEnded?.();
          },
        },
      });
    });

    return () => {
      cancelled = true;
      if (poll) clearInterval(poll);
      player?.destroy();
      mount.remove();
      cb.current.onReady(null);
    };
  }, [videoId, cb]);

  return <div ref={host} className="h-full w-full *:h-full *:w-full" />;
}
