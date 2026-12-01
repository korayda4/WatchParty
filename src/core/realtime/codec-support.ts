import { VIDEO_CODECS, type VideoCodec } from "./sdp";

export type CodecCaps = { supported: boolean; powerEfficient: boolean; smooth: boolean };
export type CodecSupport = Record<VideoCodec, CodecCaps>;

const NONE: CodecCaps = { supported: false, powerEfficient: false, smooth: false };
const PROBE = { width: 1920, height: 1080, framerate: 60, bitrate: 20_000_000 };

function webrtcCodecs(direction: "send" | "receive"): Set<string> {
  const caps =
    direction === "send"
      ? globalThis.RTCRtpSender?.getCapabilities?.("video")
      : globalThis.RTCRtpReceiver?.getCapabilities?.("video");
  return new Set((caps?.codecs ?? []).map((c) => c.mimeType.split("/")[1]?.toUpperCase() ?? ""));
}

async function probe(direction: "encode" | "decode", codec: VideoCodec): Promise<CodecCaps> {
  if (!webrtcCodecs(direction === "encode" ? "send" : "receive").has(codec)) return NONE;
  try {
    const video = { contentType: `video/${codec}`, ...PROBE };
    const mc = navigator.mediaCapabilities;
    const r =
      direction === "encode"
        ? await mc.encodingInfo({ type: "webrtc", video } as MediaEncodingConfiguration)
        : await mc.decodingInfo({ type: "webrtc", video } as MediaDecodingConfiguration);
    return { supported: r.supported, powerEfficient: r.powerEfficient, smooth: r.smooth };
  } catch {
    // Media Capabilities for WebRTC unavailable: the codec works, efficiency unknown.
    return { supported: true, powerEfficient: false, smooth: true };
  }
}

async function probeAll() {
  const encode = {} as CodecSupport;
  const decode = {} as CodecSupport;
  await Promise.all(
    VIDEO_CODECS.map(async (c) => {
      [encode[c], decode[c]] = await Promise.all([probe("encode", c), probe("decode", c)]);
    }),
  );
  return { encode, decode };
}

let cached: ReturnType<typeof probeAll> | null = null;

/** Which codecs this browser can encode/decode, and which run on hardware (power-efficient). Cached. */
export function getCodecSupport() {
  cached ??= probeAll();
  return cached;
}

/**
 * Best codec for a high-quality stream: a hardware encoder here that the other side can
 * decode smoothly. VP8 is the universal software fallback.
 */
export function pickCodec(encode: CodecSupport, remoteDecode: CodecSupport | null, exclude?: VideoCodec): VideoCodec {
  for (const c of ["H264", "VP9", "AV1"] as const) {
    if (c === exclude) continue;
    const e = encode[c];
    const d = remoteDecode?.[c];
    const remoteOk = !remoteDecode || (d && d.supported && (d.powerEfficient || d.smooth));
    if (e.supported && e.powerEfficient && remoteOk) return c;
  }
  return "VP8";
}

export function sanitizeSupport(x: unknown): CodecSupport | null {
  if (!x || typeof x !== "object") return null;
  const out = {} as CodecSupport;
  for (const c of VIDEO_CODECS) {
    const v = (x as Record<string, Partial<CodecCaps> | undefined>)[c];
    out[c] = { supported: !!v?.supported, powerEfficient: !!v?.powerEfficient, smooth: !!v?.smooth };
  }
  return out;
}
