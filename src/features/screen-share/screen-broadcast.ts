import type { MediaLink, MediaSession, MediaStats, SendQuality } from "@/core/realtime/contracts";
import type { VideoCodec } from "@/core/realtime/sdp";
import {
  PRIORITY_PRESETS,
  QUALITY_PRESETS,
  SCREEN_AUDIO_KBPS,
  mediaPrefs,
  type StreamQuality,
} from "@/features/settings/media-prefs";

const RESEND_MS = 1500;
/** On restart the old session keeps flowing until the new one has had time to start. */
const HANDOVER_MS = 2500;

/** Capture constraints for a preset. Presets without a size capture at the source's native resolution (≤ 4K). */
export function captureConstraints(quality: StreamQuality, fps: number): MediaTrackConstraints {
  const q = QUALITY_PRESETS[quality];
  const size =
    q.width && q.height
      ? { width: { ideal: q.width, max: q.width }, height: { ideal: q.height, max: q.height } }
      : { width: { max: 3840 }, height: { max: 2160 } };
  return { frameRate: { ideal: fps, max: fps }, ...size };
}

/**
 * The sharer's side of a screen share: one captured stream, sent to the friend
 * as a media session that is tuned for quality and heals itself.
 */
export class ScreenBroadcast {
  session: MediaSession | null = null;
  fps: number;
  private stopped = false;
  private retry: ReturnType<typeof setTimeout> | null = null;

  constructor(
    readonly stream: MediaStream,
    public codec: VideoCodec,
    private readonly media: MediaLink,
    private readonly isConnected: () => boolean,
  ) {
    this.fps = QUALITY_PRESETS[mediaPrefs.get().streamQuality].fps;
    this.applyHints();
  }

  private get video() {
    return this.stream.getVideoTracks()[0] ?? null;
  }

  /** Start (or resume) sending to the friend. */
  send() {
    if (this.stopped || this.session || !this.isConnected()) return;
    const q = QUALITY_PRESETS[mediaPrefs.get().streamQuality];
    const session = this.media.call(this.stream, "screen", {
      sdp: {
        codec: this.codec,
        video: { startKbps: q.startKbps, minKbps: q.minKbps, maxKbps: q.maxKbps },
        audio: { stereo: true, maxKbps: SCREEN_AUDIO_KBPS },
      },
    });
    if (!session) return;
    this.session = session;
    session.setSendQuality(this.sendQuality());
    session.onClose(() => {
      if (this.session !== session) return;
      this.session = null;
      // Dropped mid-share (network blip, ICE failure): heal on our own.
      this.scheduleResend();
    });
  }

  /** New session: fresh bandwidth estimate (and codec, if changed). Seamless for the viewer. */
  restart() {
    const old = this.session;
    this.session = null;
    this.send();
    if (old) setTimeout(() => old.close(), HANDOVER_MS);
  }

  setCodec(codec: VideoCodec) {
    if (codec === this.codec) return false;
    this.codec = codec;
    this.restart();
    return true;
  }

  /** Session-only framerate cap (keeps resolution). */
  setFps(fps: number) {
    this.fps = fps;
    void this.video?.applyConstraints(captureConstraints(mediaPrefs.get().streamQuality, fps)).catch(() => {});
    this.session?.setSendQuality(this.sendQuality());
  }

  /** Re-apply the user's quality / priority settings to the live share. */
  applyPrefs() {
    const quality = mediaPrefs.get().streamQuality;
    this.fps = QUALITY_PRESETS[quality].fps;
    this.applyHints();
    void this.video?.applyConstraints(captureConstraints(quality, this.fps)).catch(() => {});
    this.session?.setSendQuality(this.sendQuality());
  }

  getStats(): Promise<MediaStats | null> {
    return this.session?.getStats("out") ?? Promise.resolve(null);
  }

  /** The friend left: drop the session but keep capturing, so sharing resumes when they return. */
  detach() {
    const s = this.session;
    this.session = null;
    s?.close();
  }

  stop() {
    this.stopped = true;
    if (this.retry) clearTimeout(this.retry);
    this.detach();
    this.stream.getTracks().forEach((t) => t.stop());
  }

  private scheduleResend() {
    if (this.stopped || this.retry) return;
    this.retry = setTimeout(() => {
      this.retry = null;
      this.send();
    }, RESEND_MS);
  }

  private applyHints() {
    const video = this.video;
    if (video) video.contentHint = PRIORITY_PRESETS[mediaPrefs.get().streamPriority].contentHint;
    // Film audio: no speech-oriented processing.
    this.stream.getAudioTracks().forEach((t) => (t.contentHint = "music"));
  }

  private sendQuality(): SendQuality {
    const p = mediaPrefs.get();
    return {
      maxBitrateKbps: QUALITY_PRESETS[p.streamQuality].maxKbps,
      maxFramerate: this.fps,
      degradation: PRIORITY_PRESETS[p.streamPriority].degradation,
      priority: "high",
      audioMaxKbps: SCREEN_AUDIO_KBPS,
    };
  }
}
