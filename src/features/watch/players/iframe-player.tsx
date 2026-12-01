"use client";

import { useEffect } from "react";
import type { PlayerProps } from "./contracts";

/** Third-party embed: cross-origin, so it can't be controlled — sync manually. */
export function IframePlayer({ url, onReady }: Pick<PlayerProps, "onReady"> & { url: string }) {
  useEffect(() => onReady(null), [url, onReady]);

  return (
    <iframe
      key={url}
      src={url}
      className="h-full w-full border-0 bg-black"
      allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
      allowFullScreen
    />
  );
}
