"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { LocalMedia, type LocalMediaState } from "./local-media";

const LocalMediaContext = createContext<LocalMedia | null>(null);

/**
 * Keeps one microphone owner alive from the lobby through the room.
 * `restore` re-opens the mic from saved preferences right away (used when a reload skips the lobby).
 */
export function LocalMediaProvider({ children, restore = false }: { children: ReactNode; restore?: boolean }) {
  const [media] = useState(() => new LocalMedia());

  useEffect(() => {
    media.start();
    if (restore) void media.restore();
    return () => media.dispose();
  }, [media, restore]);

  return <LocalMediaContext.Provider value={media}>{children}</LocalMediaContext.Provider>;
}

export function useLocalMedia(): { media: LocalMedia; state: LocalMediaState } {
  const media = useContext(LocalMediaContext);
  if (!media) throw new Error("useLocalMedia must be used inside <LocalMediaProvider>");
  const state = useSyncExternalStore(media.subscribe, media.getState, media.getState);
  return { media, state };
}
