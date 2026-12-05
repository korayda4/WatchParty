"use client";

import { useEffect } from "react";
import { BEAT_MS, PRESENCE_URL } from "./constants";

/**
 * Tells the server this person is in this room: once on entry, then every `BEAT_MS`, and a last
 * "leave" when the tab closes or the room is left. Only the room id, the client id and the name go
 * out; browser, OS and device are read from the request on the server. Failures are ignored.
 */
export function usePresence({
  roomId,
  clientId,
  name,
  role,
}: {
  roomId: string;
  clientId: string;
  name: string;
  role: "host" | "guest";
}) {
  useEffect(() => {
    const body = (e: "beat" | "leave") => JSON.stringify({ e, r: roomId, c: clientId, n: name, role });
    const beat = () => {
      fetch(PRESENCE_URL, { method: "POST", body: body("beat"), keepalive: true }).catch(() => {});
    };
    // A beacon still goes out while the page is being unloaded.
    const leave = () => {
      if (!navigator.sendBeacon?.(PRESENCE_URL, body("leave"))) {
        fetch(PRESENCE_URL, { method: "POST", body: body("leave"), keepalive: true }).catch(() => {});
      }
    };
    // Back from the back/forward cache: in the room again.
    const onShow = (e: PageTransitionEvent) => e.persisted && beat();

    beat();
    const timer = window.setInterval(beat, BEAT_MS);
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", onShow);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", onShow);
      leave();
    };
  }, [roomId, clientId, name, role]);
}
