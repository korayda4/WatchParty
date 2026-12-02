"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLatest } from "@/core/hooks/use-latest";
import { getCodecSupport, pickCodec, sanitizeSupport, type CodecSupport } from "@/core/realtime/codec-support";
import type { MediaLink, MediaSession, MediaStats, MessageBus } from "@/core/realtime/contracts";
import type { VideoCodec } from "@/core/realtime/sdp";
import type { RoomMessage, StreamFix } from "@/features/room/protocol";
import { BUFFER_PRESETS, QUALITY_ORDER, QUALITY_PRESETS, mediaPrefs, type MediaPrefs } from "@/features/settings/media-prefs";
import { ScreenBroadcast, captureConstraints } from "./screen-broadcast";

export const canShareScreen = () =>
  typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getDisplayMedia === "function";

/**
 * Sharing the whole screen with system audio would also capture this tab, i.e. the
 * friend's own voice, and send it straight back to them as an echo. Where the
 * browser can, leave this tab's sound out of the capture.
 */
const restrictOwnAudio = () =>
  (navigator.mediaDevices.getSupportedConstraints() as MediaTrackSupportedConstraints & { restrictOwnAudio?: boolean })
    .restrictOwnAudio
    ? { restrictOwnAudio: true }
    : {};

function displayOptions(): DisplayMediaStreamOptions {
  const quality = mediaPrefs.get().streamQuality;
  return {
    video: captureConstraints(quality, QUALITY_PRESETS[quality].fps),
    // Tab/system audio: stereo, no voice processing, so music & dialogue stay intact.
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: { ideal: 2 },
      ...restrictOwnAudio(),
    },
    selfBrowserSurface: "exclude",
    surfaceSwitching: "include",
    systemAudio: "include",
  } as DisplayMediaStreamOptions;
}

type FocusController = { setFocusBehavior(b: "focus-captured-surface" | "no-focus-change"): void };

/** CaptureController lets the page decide whether the browser switches to the shared tab. */
function makeCaptureController(): FocusController | null {
  const Ctor = (globalThis as { CaptureController?: new () => FocusController }).CaptureController;
  return Ctor ? new Ctor() : null;
}

const bufferMs = () => BUFFER_PRESETS[mediaPrefs.get().streamBuffer].ms;
const watched = (p: MediaPrefs) => `${p.streamQuality}|${p.streamPriority}`;

/**
 * Screen (tab) sharing, built for watching films together:
 * whoever shares last wins, the viewer only receives, and the sender's
 * quality, codec and recovery are managed by ScreenBroadcast.
 */
export function useScreenShare(media: MediaLink, bus: MessageBus<RoomMessage>, connected: boolean) {
  const [localShare, setLocalShare] = useState<MediaStream | null>(null);
  const [remoteShare, setRemoteShare] = useState<MediaStream | null>(null);
  const [codec, setCodec] = useState<VideoCodec | null>(null);
  const broadcast = useRef<ScreenBroadcast | null>(null);
  const incoming = useRef<MediaSession | null>(null);
  const remoteDecode = useRef<CodecSupport | null>(null);
  const connectedRef = useLatest(connected);

  // Probe codecs early so starting a share isn't delayed.
  useEffect(() => void getCodecSupport(), []);

  const dropIncoming = useCallback(() => {
    const s = incoming.current;
    incoming.current = null;
    s?.close();
    setRemoteShare(null);
  }, []);

  const stop = useCallback(
    (notify = true) => {
      const b = broadcast.current;
      if (!b) return;
      broadcast.current = null;
      b.stop();
      setLocalShare(null);
      setCodec(null);
      if (notify) bus.send({ t: "screen-end" });
    },
    [bus],
  );

  /** Codec for a new share: the user's choice, or the best hardware codec both sides handle. */
  const resolveCodec = useCallback(async (exclude?: VideoCodec): Promise<VideoCodec> => {
    const pref = mediaPrefs.get().streamCodec;
    if (pref !== "auto" && pref !== exclude) return pref;
    const { encode } = await getCodecSupport();
    return pickCodec(encode, remoteDecode.current, exclude);
  }, []);

  const start = useCallback(async () => {
    let stream: MediaStream;
    const controller = makeCaptureController();
    try {
      // Must be the first await: the picker needs the click's user activation.
      stream = await navigator.mediaDevices.getDisplayMedia({ ...displayOptions(), ...(controller ? { controller } : {}) });
    } catch {
      return; // picker cancelled
    }
    // Chrome normally jumps to the shared tab. Stay here instead: the share plays full size on
    // this page with the room's overlays. Has to run right after the picker resolves.
    try {
      controller?.setFocusBehavior("no-focus-change");
    } catch {
      /* window/screen shares, or an older browser */
    }
    stop(false);
    dropIncoming();
    const c = await resolveCodec();
    const b = new ScreenBroadcast(stream, c, media, () => connectedRef.current);
    broadcast.current = b;
    b.send();
    setLocalShare(stream);
    setCodec(c);
    // Browser's own "Stop sharing" bar.
    stream.getVideoTracks()[0]?.addEventListener("ended", () => broadcast.current === b && stop());
  }, [media, stop, dropIncoming, resolveCodec, connectedRef]);

  /** Apply a fix to our outgoing share. Returns whether anything changed. */
  const adjust = useCallback(
    async (fix: StreamFix): Promise<boolean> => {
      const b = broadcast.current;
      if (!b) return false;
      switch (fix) {
        case "restart":
          b.restart();
          return true;
        case "hardware-codec": {
          const stats = await b.getStats();
          // Already on a hardware encoder → nothing to gain.
          if (stats?.hardware) return false;
          const next = await resolveCodec(b.codec);
          if (broadcast.current !== b || !b.setCodec(next)) return false;
          setCodec(next);
          return true;
        }
        case "lower-fps":
          if (b.fps <= 30) return false;
          b.setFps(30);
          return true;
        case "priority-detail": {
          // "Sabit" already holds the resolution (and the bit rate, which "Netlik" would give up).
          const p = mediaPrefs.get().streamPriority;
          if (p === "detail" || p === "stable") return false;
          mediaPrefs.set({ streamPriority: "detail" });
          return true;
        }
        case "lower-quality": {
          const next = QUALITY_ORDER[QUALITY_ORDER.indexOf(mediaPrefs.get().streamQuality) + 1];
          if (!next) return false;
          mediaPrefs.set({ streamQuality: next });
          return true;
        }
        default:
          return false;
      }
    },
    [resolveCodec],
  );

  // Incoming shares, takeovers and the friend's codec capabilities.
  useEffect(() => {
    const offs = [
      media.onIncomingCall("screen", (s) => {
        stop(false); // they took over
        const prev = incoming.current;
        incoming.current = s;
        s.onStream((stream) => {
          if (incoming.current !== s) return;
          setRemoteShare(stream);
          // Restarted share: switch over only once the new picture is here.
          if (prev && prev !== s) prev.close();
        });
        s.onClose(() => {
          if (incoming.current !== s) return;
          incoming.current = null;
          setRemoteShare(null);
        });
        s.answer();
        s.setPlayoutDelay(bufferMs());
      }),
      bus.on("screen-end", dropIncoming),
      bus.on("peer-left", () => {
        dropIncoming();
        broadcast.current?.detach();
      }),
      bus.on("caps", (m) => {
        remoteDecode.current = sanitizeSupport(m.decode);
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [media, bus, stop, dropIncoming]);

  // (Re)connected: share our decoders, resume an ongoing share.
  useEffect(() => {
    if (!connected) return;
    let alive = true;
    void getCodecSupport().then((s) => alive && bus.send({ t: "caps", decode: s.decode }));
    broadcast.current?.send();
    return () => {
      alive = false;
    };
  }, [connected, bus]);

  // Live-apply settings changes.
  useEffect(() => {
    let last = mediaPrefs.get();
    return mediaPrefs.subscribe(() => {
      const now = mediaPrefs.get();
      const b = broadcast.current;
      if (now.streamBuffer !== last.streamBuffer) incoming.current?.setPlayoutDelay(bufferMs());
      if (b && watched(now) !== watched(last)) void b.applyPrefs();
      if (b && now.streamCodec !== last.streamCodec) {
        void resolveCodec().then((c) => {
          if (broadcast.current === b && b.setCodec(c)) setCodec(c);
        });
      }
      last = now;
    });
  }, [resolveCodec]);

  // Leaving the room stops capturing.
  useEffect(
    () => () => {
      broadcast.current?.stop();
      incoming.current?.close();
    },
    [],
  );

  const getStats = useCallback(
    (): Promise<MediaStats | null> =>
      incoming.current?.getStats("in") ?? broadcast.current?.getStats() ?? Promise.resolve(null),
    [],
  );

  return {
    localShare,
    remoteShare,
    codec,
    start,
    stop: () => stop(),
    adjust,
    getStats,
    supported: canShareScreen(),
  };
}
