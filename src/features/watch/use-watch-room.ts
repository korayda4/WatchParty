"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LatencyProbe, MessageBus, MessageOf } from "@/core/realtime/contracts";
import type { RoomMessage, RoomRole } from "@/features/room/protocol";
import { mediaPrefs } from "@/features/settings/media-prefs";
import type { PlaybackState, PlayerController } from "./players/contracts";
import { parseSource, type VideoSource } from "./source";
import { watchStorage, type SourceOwner } from "./watch-storage";

type WatchState = MessageOf<RoomMessage, "watch-state">;

const ECHO_GUARD_MS = 1000;
const SAVE_EVERY_MS = 2000;

/**
 * On (re)connect both sides send their state. Who yields:
 * - an empty side takes the other's video,
 * - the side that just (re)loaded takes the side that kept playing,
 * - otherwise the guest follows the host.
 */
function shouldAdopt(mine: { url: string | null; fresh: boolean }, theirs: WatchState, role: RoomRole) {
  if (!theirs.url) return false;
  if (!mine.url) return true;
  if (mine.fresh !== theirs.fresh) return mine.fresh;
  return role === "guest";
}

/**
 * Keeps the video source and playback state in sync between both peers,
 * survives reloads (localStorage) and compensates for network latency.
 */
export function useWatchRoom(
  bus: MessageBus<RoomMessage>,
  opts: { roomId: string; connected: boolean; role: RoomRole; latency: LatencyProbe },
) {
  const { roomId, connected, role, latency } = opts;
  const [restored] = useState(() => watchStorage.load(roomId));
  const [source, setSource] = useState<VideoSource | null>(() => (restored ? parseSource(restored.url) : null));
  const [openedBy, setOpenedBy] = useState<SourceOwner | null>(() => (restored ? (restored.by ?? null) : null));
  const openedByRef = useRef(openedBy);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [controllable, setControllable] = useState(false);

  const sourceRef = useRef<VideoSource | null>(source);
  const controller = useRef<PlayerController | null>(null);
  /** What playback should be once the player is ready (also replayed by resume()). */
  const desired = useRef<PlaybackState | null>(restored ? { playing: restored.playing, time: restored.time } : null);
  const pendingApply = useRef(!!restored);
  const ignoreLocalUntil = useRef(0);
  const fresh = useRef(true);

  const knownState = useCallback((): PlaybackState | null => {
    const c = controller.current;
    return c ? { playing: c.isPlaying(), time: c.getTime() } : desired.current;
  }, []);

  const persist = useCallback(() => {
    const src = sourceRef.current;
    const st = knownState();
    if (src)
      watchStorage.save(roomId, {
        url: src.url,
        time: st?.time ?? 0,
        playing: st?.playing ?? false,
        by: openedByRef.current ?? undefined,
      });
    else watchStorage.clear(roomId);
  }, [roomId, knownState]);

  const changeSource = useCallback(
    (next: VideoSource | null, by: SourceOwner) => {
      sourceRef.current = next;
      desired.current = null;
      pendingApply.current = false;
      openedByRef.current = next ? by : null;
      setSource(next);
      setOpenedBy(next ? by : null);
      if (next) watchStorage.save(roomId, { url: next.url, time: 0, playing: false, by });
      else watchStorage.clear(roomId);
    },
    [roomId],
  );

  const applySync = useCallback(
    (m: PlaybackState) => {
      desired.current = m;
      const c = controller.current;
      if (!c) {
        pendingApply.current = true;
        return;
      }
      pendingApply.current = false;
      // While playing, the sender has moved on by ~half the round trip.
      const lead = m.playing ? (latency.getLatency() ?? 0) / 2000 : 0;
      const target = m.time + lead;
      ignoreLocalUntil.current = Date.now() + ECHO_GUARD_MS;
      if (Math.abs(c.getTime() - target) > mediaPrefs.get().syncTolerance) c.seek(target);
      if (m.playing && !c.isPlaying()) c.play();
      else if (!m.playing && c.isPlaying()) c.pause();
    },
    [latency],
  );

  const runCountdown = useCallback(() => {
    let n = 3;
    setCountdown(n);
    const id = setInterval(() => {
      n -= 1;
      setCountdown(n);
      if (n < 0) {
        clearInterval(id);
        setCountdown(null);
      }
    }, 1000);
  }, []);

  // ---- incoming messages ----
  useEffect(() => {
    const offs = [
      // The friend's link opens here too: nobody has to paste it twice.
      bus.on("source", (m) => changeSource(parseSource(m.url), "friend")),
      bus.on("sync", applySync),
      bus.on("countdown", runCountdown),
      bus.on("watch-state", (m) => {
        const mine = { url: sourceRef.current?.url ?? null, fresh: fresh.current };
        fresh.current = false;
        if (!shouldAdopt(mine, m, role)) return;
        if (m.url !== mine.url) changeSource(parseSource(m.url!), "friend");
        applySync({ playing: !!m.playing, time: Number(m.time) || 0 });
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [bus, role, changeSource, applySync, runCountdown]);

  // (Re)connected: exchange state so whoever reloaded catches up.
  useEffect(() => {
    if (!connected) return;
    const st = knownState();
    bus.send({
      t: "watch-state",
      url: sourceRef.current?.url ?? null,
      playing: st?.playing ?? false,
      time: st?.time ?? 0,
      fresh: fresh.current,
    });
  }, [bus, connected, knownState]);

  // Persist position periodically and when the tab goes away.
  useEffect(() => {
    const id = setInterval(persist, SAVE_EVERY_MS);
    window.addEventListener("pagehide", persist);
    return () => {
      clearInterval(id);
      window.removeEventListener("pagehide", persist);
    };
  }, [persist]);

  // ---- player callbacks (stable) ----
  const onReady = useCallback(
    (c: PlayerController | null) => {
      controller.current = c;
      setControllable(!!c);
      if (c && pendingApply.current && desired.current) applySync(desired.current);
    },
    [applySync],
  );

  const onLocalChange = useCallback(
    (state: PlaybackState) => {
      desired.current = state;
      if (Date.now() < ignoreLocalUntil.current) return;
      bus.send({ t: "sync", ...state });
    },
    [bus],
  );

  // ---- user actions ----
  const open = (input: string) => {
    const next = parseSource(input);
    if (!next) return false;
    changeSource(next, "me");
    bus.send({ t: "source", url: next.url });
    return true;
  };

  const pushSync = () => {
    const st = knownState();
    if (st) bus.send({ t: "sync", ...st });
  };

  const startCountdown = () => {
    bus.send({ t: "countdown" });
    runCountdown();
  };

  /** Whether `url` is still what's on the stage (an old player's late "ended" must not move the queue on). */
  const isCurrent = (url: string) => sourceRef.current?.url === url;

  /** Re-apply the intended playback (e.g. after a click unlocks autoplay post-reload). */
  const resume = () => {
    if (desired.current) applySync(desired.current);
  };

  /** Gently pause local playback & save timestamp when switching from Watch to Games mode. */
  const pauseForSwitch = useCallback(() => {
    const c = controller.current;
    if (c) {
      const time = c.getTime();
      desired.current = { playing: false, time };
      pendingApply.current = true;
      ignoreLocalUntil.current = Date.now() + ECHO_GUARD_MS;
      if (c.isPlaying()) c.pause();
    } else if (desired.current) {
      desired.current = { ...desired.current, playing: false };
      pendingApply.current = true;
    }
    persist();
  }, [persist]);

  return {
    source,
    openedBy,
    countdown,
    controllable,
    open,
    isCurrent,
    pushSync,
    startCountdown,
    resume,
    pauseForSwitch,
    onReady,
    onLocalChange,
  };
}
