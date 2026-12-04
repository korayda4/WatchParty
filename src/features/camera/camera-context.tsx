"use client";

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { LocalCamera, type LocalCameraState } from "./local-camera";

const LocalCameraContext = createContext<LocalCamera | null>(null);

/** Lets the room's settings dialog reach the camera; the lobby has none. */
export const LocalCameraProvider = LocalCameraContext.Provider;

/** The room's camera, or null outside a room (e.g. the lobby's settings). */
export const useLocalCamera = () => useContext(LocalCameraContext);

/**
 * Creates the room's camera owner. It starts off; `restore` turns it back on
 * once if it was on when the page went away (a reload straight back into the room).
 */
export function useLocalCameraOwner(restore: boolean): LocalCamera {
  const [camera] = useState(() => new LocalCamera());
  // One-shot: a later re-show of the page (Activity) or a strict-mode remount doesn't turn it on again.
  const restorePending = useRef(restore);

  useEffect(() => {
    camera.start();
    if (restorePending.current) {
      void camera.restore().then((finished) => {
        if (finished) restorePending.current = false;
      });
    }
    return () => camera.dispose();
  }, [camera]);

  return camera;
}

const noop = () => () => {};
const OFF_STATE: LocalCameraState = { on: false, permission: "unknown", busy: false, track: null, stream: null, error: null };
const offState = () => OFF_STATE;

export function useCameraState(camera: LocalCamera | null): LocalCameraState {
  return useSyncExternalStore(camera?.subscribe ?? noop, camera?.getState ?? offState, camera?.getState ?? offState);
}
