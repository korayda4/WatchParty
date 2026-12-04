import type { MediaConnection } from "peerjs";
import type { MediaSession, MediaStats, QualityLimitation, SendQuality } from "@/core/realtime/contracts";
import { tuneSdp, type SdpTuning } from "@/core/realtime/sdp";

type Stat = Record<string, unknown> & { id: string; type: string; timestamp: number; kind?: string };
type ReceiverWithDelay = RTCRtpReceiver & { jitterBufferTarget?: number | null; playoutDelayHint?: number | null };
type EncodingExt = RTCRtpEncodingParameters & { priority?: string; networkPriority?: string };

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const scale = (v: unknown, k: number) => {
  const n = num(v);
  return n === null ? null : n * k;
};

/** Remembers the previous value of each counter, so samples report per-interval deltas. */
class Deltas {
  private prev = new Map<string, number>();
  delta(key: string, value: number | null): number | null {
    if (value === null) return null;
    const p = this.prev.get(key);
    this.prev.set(key, value);
    return p === undefined ? null : value - p;
  }
}

export const sdpTransformFor = (tuning: SdpTuning | null | undefined) =>
  tuning ? (sdp: string) => tuneSdp(sdp, tuning) : undefined;

/** Adapts a PeerJS MediaConnection to the transport-agnostic MediaSession. */
export function wrapMediaConnection(mc: MediaConnection, requestedTuning: SdpTuning | null = null): MediaSession {
  let playoutDelay: number | null = null;
  let quality: SendQuality | null = null;
  let watching = false;
  const deltas = new Deltas();
  const pc = () => mc.peerConnection as RTCPeerConnection | undefined;

  const applyDelay = () => {
    if (playoutDelay === null) return;
    for (const r of pc()?.getReceivers() ?? []) {
      const rx = r as ReceiverWithDelay;
      // Standard (ms) where supported, legacy Chrome hint (s) otherwise.
      if (rx.jitterBufferTarget !== undefined) rx.jitterBufferTarget = playoutDelay;
      else rx.playoutDelayHint = playoutDelay / 1000;
    }
  };

  const applyQuality = async () => {
    const q = quality;
    const c = pc();
    if (!q || !c) return;
    for (const sender of c.getSenders()) {
      const kind = sender.track?.kind;
      const params = sender.getParameters();
      const enc = params.encodings?.[0] as EncodingExt | undefined;
      if (!kind || !enc) continue; // not negotiated yet; re-applied once connected
      if (kind === "video") {
        enc.maxBitrate = q.maxBitrateKbps * 1000;
        if (q.maxFramerate) enc.maxFramerate = q.maxFramerate;
        if (q.priority) {
          enc.priority = q.priority;
          enc.networkPriority = q.priority;
        }
        // Only sessions that ask for these (the camera) touch them; the screen share never sets them.
        if (q.scaleResolutionDownBy !== undefined) enc.scaleResolutionDownBy = Math.max(1, q.scaleResolutionDownBy);
        if (q.active !== undefined) enc.active = q.active;
      } else {
        if (q.audioMaxKbps) enc.maxBitrate = q.audioMaxKbps * 1000;
        enc.priority = "high";
        enc.networkPriority = "high";
      }
      await sender.setParameters(params).catch(() => {});
      // Separate call: if a browser rejects this field, the bitrate above still sticks.
      if (kind === "video" && q.degradation) {
        // Newest value first; older browsers reject it, so step back to the closest one they know.
        const candidates =
          q.degradation === "maintain-framerate-and-resolution" ? [q.degradation, "maintain-resolution"] : [q.degradation];
        for (const pref of candidates) {
          const p2 = sender.getParameters() as Omit<RTCRtpSendParameters, "degradationPreference"> & {
            degradationPreference?: string;
          };
          p2.degradationPreference = pref;
          const ok = await Promise.resolve()
            .then(() => sender.setParameters(p2 as RTCRtpSendParameters))
            .then(
              () => true,
              () => false,
            );
          if (ok) break;
        }
      }
    }
  };

  // Settings must survive negotiation: re-apply once the connection is up.
  const watchConnection = () => {
    const c = pc();
    if (!c || watching) return;
    watching = true;
    const onState = () => {
      if (c.connectionState !== "connected") return;
      applyDelay();
      void applyQuality();
    };
    c.addEventListener("connectionstatechange", onState);
    onState();
  };
  watchConnection(); // outgoing calls already have their RTCPeerConnection

  async function getStats(prefer: "in" | "out" = "in"): Promise<MediaStats | null> {
    const c = pc();
    if (!c) return null;
    const report = await c.getStats();
    const byId = new Map<string, Stat>();
    report.forEach((s: Stat) => byId.set(s.id, s));
    const all = [...byId.values()];
    const find = (type: string, kind?: string) => all.filter((s) => s.type === type && (!kind || s.kind === kind));

    // Path: the selected candidate pair tells us RTT, spare upload, and direct vs. TURN relay.
    const transport = find("transport").find((s) => s.selectedCandidatePairId);
    const pair =
      (transport && byId.get(transport.selectedCandidatePairId as string)) ??
      find("candidate-pair").find((s) => s.nominated && s.state === "succeeded");
    const localCand = pair && byId.get(pair.localCandidateId as string);
    const remoteCand = pair && byId.get(pair.remoteCandidateId as string);
    const route: MediaStats["route"] = pair
      ? localCand?.candidateType === "relay" || remoteCand?.candidateType === "relay"
        ? "relay"
        : "direct"
      : null;

    const inV = find("inbound-rtp", "video")[0];
    const inA = find("inbound-rtp", "audio")[0];
    const outV = find("outbound-rtp", "video").sort((a, b) => (num(b.bytesSent) ?? 0) - (num(a.bytesSent) ?? 0))[0];
    const outA = find("outbound-rtp", "audio")[0];
    const hasIn = !!(inV || inA);
    const hasOut = !!(outV || outA);
    const direction: MediaStats["direction"] = prefer === "in" ? (hasIn ? "in" : "out") : hasOut ? "out" : "in";

    const kbpsOf = (s: Stat | undefined, field: "bytesReceived" | "bytesSent") => {
      if (!s) return null;
      const bytes = deltas.delta(`${s.id}:${field}`, num(s[field]));
      const ms = deltas.delta(`${s.id}:ts`, s.timestamp);
      return bytes !== null && ms ? Math.max(0, (bytes * 8) / ms) : null; // bytes·8/ms = kbit/s
    };
    const codecOf = (s: Stat | undefined) => {
      const codec = s?.codecId ? byId.get(s.codecId as string) : undefined;
      return typeof codec?.mimeType === "string" ? (codec.mimeType.split("/")[1]?.toUpperCase() ?? null) : null;
    };

    const base = {
      direction,
      rttMs: scale(pair?.currentRoundTripTime, 1000),
      route,
      availableOutKbps: scale(pair?.availableOutgoingBitrate, 1 / 1000),
    };

    if (direction === "in") {
      const v = inV;
      const lossSrc = inV ?? inA;
      const lost = lossSrc ? deltas.delta(`${lossSrc.id}:lost`, num(lossSrc.packetsLost)) : null;
      const recv = lossSrc ? deltas.delta(`${lossSrc.id}:recv`, num(lossSrc.packetsReceived)) : null;
      const jbDelay = v ? deltas.delta(`${v.id}:jbd`, num(v.jitterBufferDelay)) : null;
      const jbCount = v ? deltas.delta(`${v.id}:jbc`, num(v.jitterBufferEmittedCount)) : null;
      const cumulativeBuffer =
        num(v?.jitterBufferDelay) !== null && num(v?.jitterBufferEmittedCount)
          ? (num(v?.jitterBufferDelay)! / num(v?.jitterBufferEmittedCount)!) * 1000
          : null;
      const dropped = v ? deltas.delta(`${v.id}:drop`, num(v.framesDropped)) : null;
      const frames = v ? deltas.delta(`${v.id}:frames`, num(v.framesReceived)) : null;
      return {
        ...base,
        codec: codecOf(v),
        width: num(v?.frameWidth),
        height: num(v?.frameHeight),
        fps: num(v?.framesPerSecond),
        kbps: kbpsOf(v, "bytesReceived"),
        sourceWidth: null,
        sourceHeight: null,
        sourceFps: null,
        targetKbps: null,
        limitation: null,
        hardware: typeof v?.powerEfficientDecoder === "boolean" ? v.powerEfficientDecoder : null,
        implementation: typeof v?.decoderImplementation === "string" ? v.decoderImplementation : null,
        lossPct: lost !== null && recv !== null && lost + recv > 0 ? Math.max(0, (lost / (lost + recv)) * 100) : null,
        jitterMs: scale(lossSrc?.jitter, 1000),
        bufferMs: jbDelay !== null && jbCount ? (jbDelay / jbCount) * 1000 : cumulativeBuffer,
        freezes: Math.max(0, (v ? deltas.delta(`${v.id}:freeze`, num(v.freezeCount)) : 0) ?? 0),
        droppedPct: dropped !== null && frames ? Math.max(0, (dropped / frames) * 100) : null,
        audioKbps: kbpsOf(inA, "bytesReceived"),
      };
    }

    // Outgoing: loss/jitter come back from the receiver in RTCP reports.
    const v = outV;
    const rtcp = all.find((s) => s.type === "remote-inbound-rtp" && s.localId === (outV ?? outA)?.id);
    const source = find("media-source", "video")[0];
    return {
      ...base,
      rttMs: base.rttMs ?? scale(rtcp?.roundTripTime, 1000),
      codec: codecOf(v),
      width: num(v?.frameWidth),
      height: num(v?.frameHeight),
      fps: num(v?.framesPerSecond),
      kbps: kbpsOf(v, "bytesSent"),
      sourceWidth: num(source?.width),
      sourceHeight: num(source?.height),
      sourceFps: num(source?.framesPerSecond),
      targetKbps: scale(v?.targetBitrate, 1 / 1000),
      limitation: typeof v?.qualityLimitationReason === "string" ? (v.qualityLimitationReason as QualityLimitation) : null,
      hardware: typeof v?.powerEfficientEncoder === "boolean" ? v.powerEfficientEncoder : null,
      implementation: typeof v?.encoderImplementation === "string" ? v.encoderImplementation : null,
      lossPct: scale(rtcp?.fractionLost, 100),
      jitterMs: scale(rtcp?.jitter, 1000),
      bufferMs: null,
      freezes: 0,
      droppedPct: null,
      audioKbps: kbpsOf(outA, "bytesSent"),
    };
  }

  return {
    requestedTuning,
    answer: (stream, opts) => {
      const tuning = opts?.sdp ?? requestedTuning;
      mc.answer(stream, { sdpTransform: sdpTransformFor(tuning) });
      watchConnection();
    },
    close: () => mc.close(),
    replaceTrack: (track) => {
      const sender = pc()?.getSenders().find((s) => s.track?.kind === track.kind);
      void sender?.replaceTrack(track).catch(() => {});
    },
    setPlayoutDelay: (ms) => {
      playoutDelay = Math.max(0, Math.round(ms));
      watchConnection();
      applyDelay();
    },
    setSendQuality: (q) => {
      quality = q;
      watchConnection();
      void applyQuality();
    },
    getStats,
    onStream: (h) => void mc.on("stream", h),
    onClose: (h) => {
      mc.on("close", h);
      mc.on("error", h);
    },
  };
}
