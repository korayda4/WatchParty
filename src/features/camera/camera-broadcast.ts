import type { MediaLink, MediaSession, MediaStats, SendQuality } from "@/core/realtime/contracts";
import type { SdpTuning } from "@/core/realtime/sdp";

const RESEND_MS = 1500;

/**
 * VP8: universal, light at camera sizes, and a software encoder, so it never
 * competes with the screen share for the hardware encoder. Starts low and lets
 * the ladder decide how far it may climb (b=AS caps the top step).
 */
export const CAMERA_TUNING: SdpTuning = { codec: "VP8", video: { startKbps: 300, minKbps: 50, maxKbps: 1500 } };

/**
 * My camera, sent to the friend as its own one-way media session (like a screen
 * share): dials, heals itself when the session drops, follows device switches
 * with a track swap, and takes its sender parameters from the quality ladder.
 * The track belongs to LocalCamera; stopping this never turns the camera off.
 */
export class CameraBroadcast {
  session: MediaSession | null = null;
  /** When the current session was dialled (its bandwidth estimate starts from scratch). */
  startedAt = 0;
  private readonly stream: MediaStream;
  private quality: SendQuality;
  private stopped = false;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private readonly media: MediaLink;
  private readonly canSend: () => boolean;

  constructor(track: MediaStreamTrack, media: MediaLink, canSend: () => boolean, quality: SendQuality) {
    this.stream = new MediaStream([track]);
    this.media = media;
    this.canSend = canSend;
    this.quality = quality;
  }

  get track() {
    return this.stream.getVideoTracks()[0] ?? null;
  }

  /** Start (or resume) sending to the friend. */
  send() {
    if (this.stopped || this.session || !this.canSend()) return;
    const session = this.media.call(this.stream, "camera", { sdp: CAMERA_TUNING });
    if (!session) return;
    this.session = session;
    this.startedAt = Date.now();
    session.setSendQuality(this.quality);
    session.onClose(() => {
      if (this.session !== session) return;
      this.session = null;
      // Dropped mid-call (network blip, ICE failure): heal on our own.
      this.scheduleResend();
    });
  }

  setQuality(q: SendQuality) {
    this.quality = q;
    this.session?.setSendQuality(q);
  }

  /** Another camera was picked: swap the track in place (no renegotiation). */
  replaceTrack(track: MediaStreamTrack) {
    if (track === this.track) return;
    this.stream.getTracks().forEach((t) => this.stream.removeTrack(t));
    this.stream.addTrack(track);
    this.session?.replaceTrack(track);
  }

  getStats(): Promise<MediaStats | null> {
    return this.session?.getStats("out") ?? Promise.resolve(null);
  }

  /** The friend left: drop the session, keep the camera, resend when they're back. */
  detach() {
    const s = this.session;
    this.session = null;
    s?.close();
  }

  stop() {
    this.stopped = true;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.detach();
  }

  private scheduleResend() {
    if (this.stopped || this.retry) return;
    this.retry = setTimeout(() => {
      this.retry = null;
      this.send();
    }, RESEND_MS);
  }
}
