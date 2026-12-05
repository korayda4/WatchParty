"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import type { LatencyProbe, MediaLink, MessageBus } from "@/core/realtime/contracts";
import { PeerRoom } from "./peer-room";
import type { RoomMessage, RoomRole, RoomState } from "./protocol";
import { roomCredentials } from "./session-store";

const RoomContext = createContext<PeerRoom | null>(null);

export function RoomProvider({
  roomId,
  role,
  name,
  children,
  fallback = null,
}: {
  roomId: string;
  role: RoomRole;
  name: string;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const [room, setRoom] = useState<PeerRoom | null>(null);

  useEffect(() => {
    const r = new PeerRoom(roomId, role, name, roomCredentials(roomId));
    // PeerRoom owns sockets; it must be created/destroyed with the effect lifecycle.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRoom(r);
    void r.start();
    // Free the host id immediately on reload so the new tab can reclaim it.
    const onHide = () => r.destroy();
    // Back from the back/forward cache with a destroyed room: start clean.
    const onShow = (e: PageTransitionEvent) => e.persisted && window.location.reload();
    // Wi-Fi switch, waking from sleep…: renew the signalling socket and redial now, not on the next timer.
    const onOnline = () => r.networkChanged();
    window.addEventListener("pagehide", onHide);
    window.addEventListener("pageshow", onShow);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("pageshow", onShow);
      window.removeEventListener("online", onOnline);
      r.destroy();
    };
  }, [roomId, role, name]);

  if (!room) return fallback;
  return <RoomContext.Provider value={room}>{children}</RoomContext.Provider>;
}

function useRoom() {
  const room = useContext(RoomContext);
  if (!room) throw new Error("useRoom must be used inside <RoomProvider>");
  return room;
}

export function useRoomState(): RoomState {
  const room = useRoom();
  return useSyncExternalStore(room.subscribe, room.getState, room.getState);
}

export function useRoomActions() {
  const room = useRoom();
  return { accept: () => room.accept(), reject: () => room.reject() };
}

/** Round-trip time to the friend in ms (null until measured). */
export function useLatency(): number | null {
  const room = useRoom();
  return useSyncExternalStore(room.subscribeLatency, room.getLatency, room.getLatency);
}

/** Features depend on the abstractions, not on PeerRoom. */
export const useRoomBus = (): MessageBus<RoomMessage> => useRoom();
export const useMediaLink = (): MediaLink => useRoom();
export const useLatencyProbe = (): LatencyProbe => useRoom();
