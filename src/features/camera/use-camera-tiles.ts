"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";
import type { CameraTileModel } from "./components/camera-tile";
import { DEFAULT_ASPECT, type TileShape } from "./layout";
import type { FriendCamera } from "./use-camera-link";
import type { LocalCameraState } from "./local-camera";

function trackAspect(track: MediaStreamTrack | null) {
  const s = track?.getSettings();
  return s?.width && s?.height ? s.width / s.height : DEFAULT_ASPECT;
}

/**
 * The cameras to show, friend first, and each picture's real aspect ratio
 * (reported by the tiles' video elements) so the layout can size them.
 */
export function useCameraTiles(opts: {
  local: LocalCameraState;
  friend: FriendCamera;
  sendPaused: boolean;
  myName: string;
  friendName: string;
  connected: boolean;
}) {
  const { local, friend, sendPaused, myName, friendName, connected } = opts;
  const [aspects, setAspects] = useState<Partial<Record<CameraTileModel["id"], number>>>({});
  const onAspect = useCallback((id: CameraTileModel["id"], aspect: number) => {
    setAspects((prev) => (prev[id] !== undefined && Math.abs(prev[id] - aspect) < 0.01 ? prev : { ...prev, [id]: aspect }));
  }, []);

  const tiles: CameraTileModel[] = [];
  if (connected && friend.on) {
    tiles.push({
      id: "friend",
      name: friendName,
      stream: friend.stream,
      mirrored: false,
      status: friend.paused ? "paused" : friend.stream ? "live" : "connecting",
    });
  }
  if (local.on && local.stream) {
    tiles.push({ id: "me", name: myName, stream: local.stream, mirrored: true, status: "live", sendPaused: connected && sendPaused });
  }

  const shapes: TileShape[] = tiles.map((t) => ({
    id: t.id,
    aspect: aspects[t.id] ?? (t.id === "me" ? trackAspect(local.track) : DEFAULT_ASPECT),
  }));

  return { tiles, shapes, onAspect };
}

/** Content-box size of an element, kept up to date. */
export function useElementSize(ref: RefObject<HTMLElement | null>, enabled = true) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, enabled]);
  return size;
}
