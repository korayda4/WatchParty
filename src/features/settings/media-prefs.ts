import { createPersistedStore, usePersistedStore } from "@/core/lib/persisted-store";
import type { SendQuality } from "@/core/realtime/contracts";
import type { VideoCodec } from "@/core/realtime/sdp";

export type StreamQuality = "max" | "1080p60" | "1080p" | "720p";
export type StreamBuffer = "low" | "balanced" | "smooth";
export type StreamPriority = "stable" | "balanced" | "detail" | "motion";
export type CodecPreference = "auto" | VideoCodec;
export type VoiceCleanup = "off" | "standard" | "strong";

export type MediaPrefs = {
  v: number;
  // microphone + output ("" = system default)
  micId: string;
  speakerId: string;
  micOn: boolean;
  /** AI cleanup of your outgoing voice (features/call/voice-processing). */
  voiceCleanup: VoiceCleanup;
  echoCancellation: boolean;
  // volumes 0..1
  voiceVolume: number;
  screenVolume: number;
  // what you share
  streamQuality: StreamQuality;
  streamPriority: StreamPriority;
  streamCodec: CodecPreference;
  // what you watch
  streamBuffer: StreamBuffer;
  /** Delay applied to shared-screen audio when it runs ahead of the picture. */
  audioDelayMs: number;
  /** Synced players re-align when drift exceeds this (seconds). */
  syncTolerance: number;
  /** Let the app react to stutter / CPU limits on its own. */
  autoFix: boolean;
  /** Lower the shared film's sound while someone in the voice chat talks. */
  duckWhileTalking: boolean;
  // camera ("" = system default / front camera)
  camId: string;
  /** Camera was on when the page went away; only a reload back into the same room turns it on again. */
  camOn: boolean;
};

const PREFS_VERSION = 4;

export const mediaPrefs = createPersistedStore<MediaPrefs>(
  "wf:media-prefs",
  {
    v: PREFS_VERSION,
    micId: "",
    speakerId: "",
    micOn: true,
    // Both off by default: the voice goes out untouched unless you turn processing on yourself.
    voiceCleanup: "off",
    echoCancellation: false,
    voiceVolume: 1,
    screenVolume: 1,
    streamQuality: "max",
    streamPriority: "stable",
    streamCodec: "auto",
    streamBuffer: "balanced",
    audioDelayMs: 0,
    syncTolerance: 1,
    autoFix: true,
    duckWhileTalking: true,
    camId: "",
    camOn: false,
  },
  (saved) => {
    const v = saved.v ?? 1;
    if (v >= PREFS_VERSION) return saved;
    const next: Record<string, unknown> = { ...saved };
    if (v < 2) {
      // v1 capped sharing at 1080p / 5 Mbps; the room now defaults to unrestricted quality.
      // The room no longer has a camera.
      delete next.camId;
      delete next.camOn;
      next.streamQuality = "max";
    }
    if (v < 3) {
      // v3: shares run at a fixed rate and resolution by default.
      next.streamPriority = "stable";
    }
    // v4: voice cleanup and echo cancellation start off for everyone (v3 had forced echo cancellation on).
    next.voiceCleanup = "off";
    next.echoCancellation = false;
    next.v = PREFS_VERSION;
    return next as Partial<MediaPrefs>;
  },
);

export const useMediaPrefs = () => usePersistedStore(mediaPrefs);

export type QualityPreset = {
  label: string;
  hint: string;
  /** null = capture at the source's own resolution. */
  width: number | null;
  height: number | null;
  fps: number;
  /** Floor and ceiling when the priority lets the browser adapt (fixed-rate priorities ignore these). */
  minKbps: number;
  maxKbps: number;
};

export const QUALITY_PRESETS: Record<StreamQuality, QualityPreset> = {
  max: {
    label: "Maksimum",
    hint: "Kaynak çözünürlük (4K'ya kadar), 60 fps. Bit hızı çözünürlüğe göre: 1080p ≈ 15, 1440p ≈ 26, 4K ≈ 35 Mbit/sn.",
    width: null,
    height: null,
    fps: 60,
    minKbps: 1_500,
    maxKbps: 50_000,
  },
  "1080p60": {
    label: "1080p 60",
    hint: "1920×1080, 60 fps, ≈ 15 Mbit/sn.",
    width: 1920,
    height: 1080,
    fps: 60,
    minKbps: 1_500,
    maxKbps: 20_000,
  },
  "1080p": {
    label: "1080p",
    hint: "1920×1080, 30 fps, ≈ 7.5 Mbit/sn.",
    width: 1920,
    height: 1080,
    fps: 30,
    minKbps: 1_000,
    maxKbps: 12_000,
  },
  "720p": {
    label: "720p",
    hint: "Zayıf bağlantılar için. 1280×720, 30 fps, ≈ 4 Mbit/sn.",
    width: 1280,
    height: 720,
    fps: 30,
    minKbps: 600,
    maxKbps: 6_000,
  },
};

/** Bits per pixel per frame for film content with a real-time encoder. */
const BITS_PER_PIXEL = 0.12;
const STREAM_KBPS_FLOOR = 4_000;
const STREAM_KBPS_CEILING = 35_000;

/**
 * Bit rate a share runs at for the size and frame rate actually captured:
 * ≈ 15 Mbit/s at 1080p60, ≈ 26 at 1440p60, capped at 35 for 4K.
 * Fixed-rate priorities hold the stream exactly here; adaptive ones start here.
 */
export function streamKbps(width: number, height: number, fps: number): number {
  const kbps = (width * height * fps * BITS_PER_PIXEL) / 1000;
  const clamped = Math.min(STREAM_KBPS_CEILING, Math.max(STREAM_KBPS_FLOOR, kbps));
  return Math.round(clamped / 500) * 500;
}

export const QUALITY_ORDER: StreamQuality[] = ["max", "1080p60", "1080p", "720p"];

export const PRIORITY_PRESETS: Record<
  StreamPriority,
  {
    label: string;
    hint: string;
    contentHint: string;
    degradation: NonNullable<SendQuality["degradation"]>;
    /** Hold the bit rate at the quality's target instead of letting the browser's estimate move it. */
    fixedRate: boolean;
  }
> = {
  stable: {
    label: "Sabit",
    hint: "Önerilen. Çözünürlük, kare hızı ve bit hızı yayın boyunca sabit kalır; tarayıcı kaliteyi kendiliğinden oynatmaz.",
    contentHint: "motion",
    degradation: "maintain-framerate-and-resolution",
    fixedRate: true,
  },
  detail: {
    label: "Netlik",
    hint: "Çözünürlük korunur. Zorlanırsa kare hızı düşer, görüntü hep keskin kalır.",
    contentHint: "detail",
    degradation: "maintain-resolution",
    fixedRate: false,
  },
  motion: {
    label: "Akıcılık",
    hint: "Kare hızı korunur. Zorlanırsa çözünürlük düşer, hareket hep akıcı kalır.",
    contentHint: "motion",
    degradation: "maintain-framerate",
    fixedRate: false,
  },
  balanced: {
    label: "Uyarlanır",
    hint: "Zayıf bağlantı için. Zorlanırsa çözünürlük, kare hızı ve bit hızı birlikte uyarlanır.",
    contentHint: "motion",
    degradation: "balanced",
    fixedRate: false,
  },
};

export const PRIORITY_ORDER: StreamPriority[] = ["stable", "detail", "motion", "balanced"];

export const CODEC_LABELS: Record<CodecPreference, string> = {
  auto: "Otomatik",
  H264: "H.264",
  VP9: "VP9",
  AV1: "AV1",
  VP8: "VP8",
};

export const BUFFER_PRESETS: Record<StreamBuffer, { ms: number; label: string; hint: string }> = {
  low: { ms: 0, label: "Düşük", hint: "En az gecikme. Zayıf bağlantıda takılabilir." },
  balanced: { ms: 200, label: "Dengeli", hint: "Çoğu bağlantı için önerilen." },
  smooth: { ms: 700, label: "Akıcı", hint: "Daha fazla tampon, daha az takılma. Biraz daha geriden gelir." },
};

export const BUFFER_ORDER: StreamBuffer[] = ["low", "balanced", "smooth"];

export const CLEANUP_PRESETS: Record<VoiceCleanup, { label: string; hint: string }> = {
  off: { label: "Kapalı", hint: "Varsayılan. Sesin işlenmeden gider." },
  standard: {
    label: "Standart",
    hint: "Yapay zekâ fan, klima, klavye ve sokak sesini temizler; sesin doğal kalır.",
  },
  strong: {
    label: "Güçlü",
    hint: "Standart'a ek olarak konuşmadığın anlarda mikrofonu yumuşakça kısar. Çok gürültülü ortamlar için.",
  },
};

export const CLEANUP_ORDER: VoiceCleanup[] = ["off", "standard", "strong"];

/** Screen-share audio: stereo Opus at near-transparent quality. */
export const SCREEN_AUDIO_KBPS = 256;
