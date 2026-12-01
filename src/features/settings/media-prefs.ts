import { createPersistedStore, usePersistedStore } from "@/core/lib/persisted-store";
import type { SendQuality } from "@/core/realtime/contracts";
import type { VideoCodec } from "@/core/realtime/sdp";

export type StreamQuality = "max" | "1080p60" | "1080p" | "720p";
export type StreamBuffer = "low" | "balanced" | "smooth";
export type StreamPriority = "balanced" | "detail" | "motion";
export type CodecPreference = "auto" | VideoCodec;

export type MediaPrefs = {
  v: number;
  // microphone + output ("" = system default)
  micId: string;
  speakerId: string;
  micOn: boolean;
  noiseSuppression: boolean;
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
};

const PREFS_VERSION = 2;

export const mediaPrefs = createPersistedStore<MediaPrefs>(
  "wf:media-prefs",
  {
    v: PREFS_VERSION,
    micId: "",
    speakerId: "",
    micOn: true,
    noiseSuppression: true,
    echoCancellation: true,
    voiceVolume: 1,
    screenVolume: 1,
    streamQuality: "max",
    streamPriority: "balanced",
    streamCodec: "auto",
    streamBuffer: "balanced",
    audioDelayMs: 0,
    syncTolerance: 1,
    autoFix: true,
  },
  (saved) => {
    if ((saved.v ?? 1) >= PREFS_VERSION) return saved;
    // v1 capped sharing at 1080p / 5 Mbps; the room now defaults to unrestricted quality.
    // The room no longer has a camera.
    const rest: Record<string, unknown> = { ...saved };
    delete rest.camId;
    delete rest.camOn;
    return { ...(rest as Partial<MediaPrefs>), streamQuality: "max", v: PREFS_VERSION };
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
  startKbps: number;
  minKbps: number;
  maxKbps: number;
};

export const QUALITY_PRESETS: Record<StreamQuality, QualityPreset> = {
  max: {
    label: "Maksimum",
    hint: "Kaynak çözünürlük (4K'ya kadar), 60 fps, bit hızı sınırı yok. Yükü paylaşan taraf taşır.",
    width: null,
    height: null,
    fps: 60,
    startKbps: 10_000,
    minKbps: 1_500,
    maxKbps: 50_000,
  },
  "1080p60": {
    label: "1080p 60",
    hint: "1920×1080, 60 fps, 20 Mbit/sn'ye kadar.",
    width: 1920,
    height: 1080,
    fps: 60,
    startKbps: 8_000,
    minKbps: 1_500,
    maxKbps: 20_000,
  },
  "1080p": {
    label: "1080p",
    hint: "1920×1080, 30 fps, 12 Mbit/sn'ye kadar.",
    width: 1920,
    height: 1080,
    fps: 30,
    startKbps: 6_000,
    minKbps: 1_000,
    maxKbps: 12_000,
  },
  "720p": {
    label: "720p",
    hint: "Zayıf bağlantılar için. 1280×720, 30 fps, 6 Mbit/sn'ye kadar.",
    width: 1280,
    height: 720,
    fps: 30,
    startKbps: 3_000,
    minKbps: 600,
    maxKbps: 6_000,
  },
};

export const QUALITY_ORDER: StreamQuality[] = ["max", "1080p60", "1080p", "720p"];

export const PRIORITY_PRESETS: Record<
  StreamPriority,
  { label: string; hint: string; contentHint: string; degradation: NonNullable<SendQuality["degradation"]> }
> = {
  balanced: {
    label: "Dengeli",
    hint: "Film için önerilen. Zorlanırsa çözünürlük ve kare hızı birlikte uyarlanır.",
    contentHint: "motion",
    degradation: "balanced",
  },
  detail: {
    label: "Netlik",
    hint: "Çözünürlük korunur. Zorlanırsa kare hızı düşer, görüntü hep keskin kalır.",
    contentHint: "detail",
    degradation: "maintain-resolution",
  },
  motion: {
    label: "Akıcılık",
    hint: "Kare hızı korunur. Zorlanırsa çözünürlük düşer, hareket hep akıcı kalır.",
    contentHint: "motion",
    degradation: "maintain-framerate",
  },
};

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

/** Screen-share audio: stereo Opus at near-transparent quality. */
export const SCREEN_AUDIO_KBPS = 256;
