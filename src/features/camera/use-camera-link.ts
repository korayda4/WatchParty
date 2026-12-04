"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLatest } from "@/core/hooks/use-latest";
import type { MediaLink, MediaSession, MessageBus, SendQuality } from "@/core/realtime/contracts";
import { toast } from "@/core/ui/toast";
import type { HealthState } from "@/features/connection-health/use-connection-health";
import type { CameraReport, RoomMessage } from "@/features/room/protocol";
import { CameraBroadcast } from "./camera-broadcast";
import { useCameraState } from "./camera-context";
import { CAMERA_LADDER, CameraLadder, PAUSED, RttBaseline, assess, capFor, sendQualityFor, type Assessment } from "./ladder";
import type { CameraError, LocalCamera } from "./local-camera";

/** The friend's report is only trusted while it is this fresh (they report every 2 s). */
const REPORT_STALE_MS = 6000;
const NO_SIGNAL: Assessment = { severity: 0, known: false, reasons: [] };

export type FriendCamera = { on: boolean; paused: boolean; stream: MediaStream | null };
type PeerCamera = { on: boolean; paused: boolean };
const PEER_OFF: PeerCamera = { on: false, paused: false };

export const CAMERA_ERROR_TEXT: Record<CameraError, string> = {
  denied: "Kamera izni yok. Adres çubuğundaki kilit simgesinden izin verebilirsin.",
  unavailable: "Kamera bulunamadı.",
  busy: "Kamera başka bir uygulamada açık.",
  lost: "Kamera bağlantısı kesildi.",
};

/** Sending side status, kept outside React state so the ladder can update it from anywhere. */
class SendStatus {
  private value = { level: null as number | null, paused: false };
  private listeners = new Set<() => void>();
  get = () => this.value;
  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };
  set(level: number | null, paused: boolean) {
    if (level === this.value.level && paused === this.value.paused) return;
    this.value = { level, paused };
    this.listeners.forEach((l) => l());
  }
}

/** Short side of what the camera captures (720 for 1280×720, also for a phone held upright). */
function shortSide(track: MediaStreamTrack | null) {
  const s = track?.getSettings();
  return s?.width && s?.height ? Math.min(s.width, s.height) : null;
}

const qualityFor = (l: CameraLadder, track: MediaStreamTrack | null, sharing: "me" | "friend" | null): SendQuality =>
  sendQualityFor(l.level, shortSide(track), sharing === "me");

/**
 * Cameras in both directions. Each person's camera is its own one-way media
 * session (the sender dials, like a screen share), with very low priority and
 * an app-level quality ladder that gives the connection back to the screen share
 * and the voice as soon as either suffers.
 */
export function useCameraLink(opts: {
  media: MediaLink;
  bus: MessageBus<RoomMessage>;
  camera: LocalCamera;
  connected: boolean;
  sharing: "me" | "friend" | null;
}) {
  const { media, bus, camera, connected, sharing } = opts;
  const local = useCameraState(camera);
  const [remote, setRemote] = useState<PeerCamera>(PEER_OFF);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  /** The friend's app has a camera (it announced its camera state); older versions never get a camera call. */
  const [friendSupports, setFriendSupports] = useState(false);
  const [status] = useState(() => new SendStatus());
  const sendStatus = useSyncExternalStore(status.subscribe, status.get, status.get);
  const [rtt] = useState(() => new RttBaseline());

  const broadcast = useRef<CameraBroadcast | null>(null);
  const ladder = useRef<CameraLadder | null>(null);
  const incoming = useRef<MediaSession | null>(null);
  const lastAssessment = useRef<Assessment>(NO_SIGNAL);
  /** Same as friendSupports, but readable synchronously from message handlers. */
  const supports = useRef(false);
  const connectedRef = useLatest(connected);
  const sharingRef = useLatest(sharing);

  // Camera on → a broadcast with a fresh ladder; off → gone. Device switches keep it (track swap below).
  useEffect(() => {
    if (!local.on) return;
    const track = camera.getState().track;
    if (!track) return;
    const l = new CameraLadder(capFor(sharingRef.current), Date.now());
    const canSend = () => connectedRef.current && supports.current;
    const b = new CameraBroadcast(track, media, canSend, qualityFor(l, track, sharingRef.current));
    ladder.current = l;
    broadcast.current = b;
    status.set(l.level, false);
    b.send();
    return () => {
      b.stop();
      if (broadcast.current === b) broadcast.current = null;
      if (ladder.current === l) ladder.current = null;
      status.set(null, false);
    };
  }, [local.on, camera, media, status, connectedRef, sharingRef]);

  // Another camera picked while on: swap the track, re-fit the ladder to its size.
  useEffect(() => {
    const b = broadcast.current;
    const l = ladder.current;
    if (!b || !l || !local.track || local.track === b.track) return;
    b.replaceTrack(local.track);
    b.setQuality(qualityFor(l, local.track, sharingRef.current));
  }, [local.track, sharingRef]);

  // (Re)connected and the friend can receive: dial.
  useEffect(() => {
    if (connected && friendSupports) broadcast.current?.send();
  }, [connected, friendSupports, local.on]);

  // A screen share started or ended: the cap (and the sharer's frame-rate ceiling) apply at once.
  useEffect(() => {
    const l = ladder.current;
    const b = broadcast.current;
    if (!l || !b) return;
    l.update(NO_SIGNAL, capFor(sharing), Date.now());
    b.setQuality(qualityFor(l, b.track, sharing));
    status.set(l.level, l.paused);
  }, [sharing, status]);

  // Tell the friend: on connect (this also says "this version has a camera") and on every change.
  const announcement = { on: local.on, paused: local.on && sendStatus.paused };
  const latestAnnouncement = useLatest(announcement);
  useEffect(() => {
    if (connected) bus.send({ t: "camera-state", on: announcement.on, paused: announcement.paused });
  }, [connected, announcement.on, announcement.paused, bus]);

  // The friend's camera: their session, their state, and them leaving.
  useEffect(() => {
    /** Heard from this friend since they (re)joined. The first word gets an answer, so a friend
     *  who arrived without our "connected" changing (a newer tab of theirs) still learns our state. */
    let heard = false;
    const drop = () => {
      const s = incoming.current;
      incoming.current = null;
      s?.close();
      setRemoteStream(null);
    };
    const offs = [
      media.onIncomingCall("camera", (s) => {
        const prev = incoming.current;
        incoming.current = s;
        s.onStream((stream) => {
          if (incoming.current !== s) return;
          setRemoteStream(stream);
          // A healed session: switch over once the new picture is here.
          if (prev && prev !== s) prev.close();
        });
        s.onClose(() => {
          if (incoming.current !== s) return;
          incoming.current = null;
          setRemoteStream(null);
        });
        s.answer(); // receive only
      }),
      bus.on("camera-state", (m) => {
        if (!heard) {
          heard = true;
          bus.send({ t: "camera-state", ...latestAnnouncement.current });
        }
        supports.current = true;
        setFriendSupports(true);
        broadcast.current?.send();
        const on = m.on === true;
        setRemote({ on, paused: on && m.paused === true });
        if (!on) drop();
      }),
      bus.on("peer-left", () => {
        heard = false;
        supports.current = false;
        setFriendSupports(false);
        setRemote(PEER_OFF);
        drop();
        broadcast.current?.detach();
      }),
    ];
    return () => {
      offs.forEach((off) => off());
      drop();
      supports.current = false;
      setFriendSupports(false);
      setRemote(PEER_OFF);
    };
  }, [media, bus, latestAnnouncement]);

  // Unplugged mid-call: say so, quietly.
  useEffect(() => {
    if (local.error === "lost") toast.show(CAMERA_ERROR_TEXT.lost, "info");
  }, [local.error]);

  /** Camera part of this side's health report (sampled with the rest every 2 s). */
  const getReport = useCallback(async (): Promise<CameraReport | null> => {
    const b = broadcast.current;
    const l = ladder.current;
    const inc = incoming.current;
    if (!b && !inc) return null;
    const [out, into] = await Promise.all([
      b ? b.getStats().catch(() => null) : null,
      inc ? inc.getStats("in").catch(() => null) : null,
    ]);
    return { out: b && l ? { level: l.level, paused: l.paused, stats: out } : null, in: into };
  }, []);

  /** One step of the quality ladder, fed with every new health sample. */
  const adapt = useCallback(
    (health: HealthState) => {
      if (health.level === "offline") {
        rtt.reset(); // a new connection may take another path
        return;
      }
      const growth = rtt.push(health.pingMs);
      const l = ladder.current;
      const b = broadcast.current;
      if (!l || !b) return;
      const now = Date.now();
      const fresh = health.remoteAt !== null && now - health.remoteAt < REPORT_STALE_MS;
      const step = CAMERA_LADDER[Math.min(l.level, PAUSED - 1)];
      const a = assess({
        sharing: health.sharing,
        camOut: b.session && !l.paused ? (health.local.camera?.out?.stats ?? null) : null,
        stepKbps: step.kbps,
        sinceChangeMs: now - Math.max(l.lastChangeAt, b.startedAt),
        screenOut: health.sharing === "me" ? health.local.screen : null,
        remote: fresh ? health.remote : null,
        localFreezes: health.local.recentFreezes,
        rttGrowthMs: growth,
      });
      lastAssessment.current = a;
      if (l.update(a, capFor(health.sharing), now)) {
        b.setQuality(qualityFor(l, b.track, health.sharing));
        status.set(l.level, l.paused);
      }
    },
    [rtt, status],
  );

  const toggle = useCallback(async () => {
    const error = await camera.toggle();
    if (error) toast.show(CAMERA_ERROR_TEXT[error], "info");
  }, [camera]);

  const sending = local.on && connected && friendSupports;
  return {
    local,
    friend: { ...remote, stream: remoteStream } satisfies FriendCamera,
    /** My camera reaches the friend's app (both sides have it, and we're connected). */
    sending,
    /** The network paused my camera; the friend sees my avatar instead. */
    sendPaused: local.on && sendStatus.paused,
    level: sendStatus.level,
    /** Cameras that can still give way before a screen-share fix is tried. */
    yieldFirst: { mine: sending && !sendStatus.paused, friend: remote.on && !remote.paused },
    toggle,
    getReport,
    adapt,
  };
}

/** Feeds every health sample to the camera's quality ladder. */
export function useCameraAdaptation(adapt: (health: HealthState) => void, health: HealthState) {
  useEffect(() => adapt(health), [adapt, health]);
}
