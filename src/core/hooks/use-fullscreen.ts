import { useCallback, useSyncExternalStore, type RefObject } from "react";

const subscribe = (cb: () => void) => {
  document.addEventListener("fullscreenchange", cb);
  return () => document.removeEventListener("fullscreenchange", cb);
};

/** Fullscreen state for a specific element. */
export function useFullscreen(ref: RefObject<HTMLElement | null>) {
  const isFullscreen = useSyncExternalStore(
    subscribe,
    () => !!document.fullscreenElement && document.fullscreenElement === ref.current,
    () => false,
  );

  const toggle = useCallback(async () => {
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    else await ref.current?.requestFullscreen().catch(() => {});
  }, [ref]);

  return { isFullscreen, toggle };
}

/**
 * Where overlays must be portaled so they stay visible: the fullscreen
 * element while something is fullscreen, otherwise <body>.
 */
export function useOverlayRoot(): HTMLElement | null {
  return useSyncExternalStore(
    subscribe,
    () => (document.fullscreenElement as HTMLElement | null) ?? document.body,
    () => null,
  );
}
