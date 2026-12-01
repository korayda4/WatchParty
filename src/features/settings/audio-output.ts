"use client";

import { useEffect, type RefObject } from "react";

type SinkElement = HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> };

/** Chrome/Edge (and Firefox behind its own picker) can route audio to a chosen speaker. */
export const canPickSpeaker = () => typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype;

/** Route a media element to the chosen output device ("" = system default). */
export function useSinkId(ref: RefObject<HTMLMediaElement | null>, sinkId: string) {
  useEffect(() => {
    const el = ref.current as SinkElement | null;
    if (!el?.setSinkId) return;
    el.setSinkId(sinkId).catch(() => {
      // Device disappeared → fall back to default.
      void el.setSinkId?.("").catch(() => {});
    });
  }, [ref, sinkId]);
}
