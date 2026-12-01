"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MediaLink, MediaSession, MediaStats, MessageBus } from "@/core/realtime/contracts";
import type { RoomMessage, RoomRole } from "@/features/room/protocol";
import type { LocalMedia } from "./local-media";

const REDIAL_MS = 2000;

/** Voice is tiny next to the stream; keep it lean but clear (Opus with in-band FEC). */
const VOICE_TUNING = { audio: { maxKbps: 48 } };

/**
 * Voice connects automatically as soon as both people are in the room.
 * The host dials, the guest auto-answers; muting and device switches are track swaps.
 */
export function useVoiceCall(opts: {
  media: MediaLink;
  bus: MessageBus<RoomMessage>;
  local: LocalMedia;
  connected: boolean;
  role: RoomRole;
  mic: boolean;
}) {
  const { media, bus, local, connected, role, mic } = opts;
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const [remoteMic, setRemoteMic] = useState(false);
  const sessionRef = useRef<MediaSession | null>(null);

  useEffect(() => {
    if (!connected) return;
    let session: MediaSession | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;

    const attach = (s: MediaSession) => {
      session?.close();
      session = s;
      sessionRef.current = s;
      s.onStream((stream) => session === s && setRemote(stream));
      s.onClose(() => {
        if (session !== s || disposed) return;
        session = null;
        sessionRef.current = null;
        setRemote(null);
        if (role === "host") timer = setTimeout(dial, REDIAL_MS);
      });
    };

    const dial = () => {
      const stream = local.getState().stream;
      const s = stream && media.call(stream, "voice", { sdp: VOICE_TUNING });
      if (s) attach(s);
      else timer = setTimeout(dial, REDIAL_MS);
    };

    const offs = [
      media.onIncomingCall("voice", (s) => {
        s.answer(local.getState().stream ?? undefined);
        attach(s);
      }),
      local.onTrackReplaced((t) => session?.replaceTrack(t)),
      bus.on("media-state", (m) => setRemoteMic(!!m.mic)),
    ];

    if (role === "host") dial();

    return () => {
      disposed = true;
      clearTimeout(timer);
      offs.forEach((off) => off());
      session?.close();
      sessionRef.current = null;
      setRemote(null);
    };
  }, [connected, role, media, bus, local]);

  // Tell the other side whether we're muted.
  useEffect(() => {
    if (connected) bus.send({ t: "media-state", mic });
  }, [connected, mic, bus]);

  const getStats = useCallback(
    (): Promise<MediaStats | null> => sessionRef.current?.getStats("in") ?? Promise.resolve(null),
    [],
  );

  return { remote, remoteMic, getStats };
}
