/**
 * Transport-agnostic contracts. Features depend on these, never on PeerJS
 * directly, so the transport (PeerJS today, Supabase/LiveKit later) can be
 * swapped without touching feature code.
 */
import type { SdpTuning } from "./sdp";

export type Message = { t: string };

export type MessageOf<M extends Message, T extends M["t"]> = Extract<M, { t: T }>;

export interface MessageBus<M extends Message> {
  send(msg: M): void;
  /** Messages that arrive before anyone listens are buffered and delivered on first subscribe. */
  on<T extends M["t"]>(type: T, handler: (msg: MessageOf<M, T>) => void): () => void;
}

/** Round-trip time to the other person, measured continuously. */
export interface LatencyProbe {
  getLatency(): number | null;
  subscribeLatency(listener: () => void): () => void;
}

/** Separate media channels: the voice call, a screen share and a camera (one session per direction). */
export type CallKind = "voice" | "screen" | "camera";

export type CallOptions = { sdp?: SdpTuning };

export type SendQuality = {
  maxBitrateKbps: number;
  maxFramerate?: number;
  /**
   * What to give up first when CPU or bandwidth run short.
   * "maintain-framerate-and-resolution" gives up nothing (frames are dropped instead);
   * browsers that don't know it fall back to "maintain-resolution".
   */
  degradation?: "balanced" | "maintain-resolution" | "maintain-framerate" | "maintain-framerate-and-resolution";
  /** Relative share of bandwidth vs. other streams. */
  priority?: "very-low" | "low" | "medium" | "high";
  audioMaxKbps?: number;
  /**
   * Send the video downscaled by this factor (≥ 1), without renegotiating.
   * Left untouched when omitted.
   */
  scaleResolutionDownBy?: number;
  /** false stops sending video entirely (the track stays live); left untouched when omitted. */
  active?: boolean;
};

export type QualityLimitation = "none" | "cpu" | "bandwidth" | "other";

/** One sample of a media session's health. Counters are per-interval deltas. */
export type MediaStats = {
  direction: "in" | "out";
  // path
  rttMs: number | null;
  route: "direct" | "relay" | null;
  availableOutKbps: number | null;
  // video
  codec: string | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  kbps: number | null;
  // sender side
  sourceWidth: number | null;
  sourceHeight: number | null;
  sourceFps: number | null;
  targetKbps: number | null;
  limitation: QualityLimitation | null;
  hardware: boolean | null;
  /** Encoder (out) or decoder (in) in use, e.g. "libvpx", "MediaFoundationVideoEncodeAccelerator". */
  implementation: string | null;
  // receiver side (sender gets loss/jitter from RTCP receiver reports)
  lossPct: number | null;
  jitterMs: number | null;
  bufferMs: number | null;
  freezes: number;
  droppedPct: number | null;
  // audio
  audioKbps: number | null;
};

export interface MediaSession {
  /** Tuning the caller asked for (incoming sessions). Mirrored into our answer by default. */
  readonly requestedTuning: SdpTuning | null;
  /** Answer with our media, or receive-only when omitted. */
  answer(stream?: MediaStream, opts?: CallOptions): void;
  close(): void;
  /** Swap an outgoing track in place (no renegotiation). */
  replaceTrack(track: MediaStreamTrack): void;
  /** Receiver playout buffer target in ms: 0 = lowest latency, higher = smoother. */
  setPlayoutDelay(ms: number): void;
  /** Bitrate/framerate caps and adaptation policy for what we send. */
  setSendQuality(q: SendQuality): void;
  /** Health sample. `prefer` picks the direction for two-way sessions. */
  getStats(prefer?: "in" | "out"): Promise<MediaStats | null>;
  onStream(handler: (stream: MediaStream) => void): void;
  onClose(handler: () => void): void;
}

export interface MediaLink {
  /** Start a media session with the connected peer. Null when nobody is connected. */
  call(stream: MediaStream, kind: CallKind, opts?: CallOptions): MediaSession | null;
  /** Incoming sessions are buffered until a handler for that kind subscribes. */
  onIncomingCall(kind: CallKind, handler: (session: MediaSession) => void): () => void;
}
