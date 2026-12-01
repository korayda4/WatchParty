/**
 * SDP tuning for high-quality streaming.
 *
 * Browsers default to conservative video bitrates (Chrome caps >540p at ~2.5 Mbps
 * and starts its bandwidth estimate around 300 kbps) and to mono ~32 kbps Opus.
 * For watching films that's far too low, so we:
 *  - put the preferred video codec first,
 *  - set start/min/max bitrate hints (x-google-*, honoured by Chromium) + b=AS,
 *  - ask for stereo, high-bitrate Opus.
 *
 * The *receiver's* answer drives what the sender actually does, so both sides
 * apply the same tuning (the caller sends it along with the call).
 */

export type VideoCodec = "H264" | "VP9" | "AV1" | "VP8";
export const VIDEO_CODECS: readonly VideoCodec[] = ["H264", "VP9", "AV1", "VP8"];

export type SdpTuning = {
  /** Preferred video codec; listed first so it wins negotiation when both sides support it. */
  codec?: VideoCodec;
  video?: { startKbps?: number; minKbps?: number; maxKbps?: number };
  audio?: { stereo?: boolean; maxKbps?: number };
};

const VIDEO_CODEC_NAMES = new Set<string>(VIDEO_CODECS);

type Param = [key: string, value: string | null];

function parseParams(s: string): Param[] {
  return s
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const i = p.indexOf("=");
      return i < 0 ? [p, null] : [p.slice(0, i), p.slice(i + 1)];
    });
}

function mergeParams(existing: string, patch: Record<string, string | number>) {
  const params = parseParams(existing);
  for (const [k, v] of Object.entries(patch)) {
    const i = params.findIndex(([pk]) => pk === k);
    if (i >= 0) params[i] = [k, String(v)];
    else params.push([k, String(v)]);
  }
  return params.map(([k, v]) => (v === null ? k : `${k}=${v}`)).join(";");
}

function reorderPayloads(mline: string, codecOf: Map<string, string>, fmtpOf: Map<string, string>, codec: VideoCodec) {
  const parts = mline.split(" ");
  const head = parts.slice(0, 3);
  const pts = parts.slice(3);
  const preferred = pts.filter((pt) => codecOf.get(pt) === codec);
  if (!preferred.length) return mline;
  const rtxFor = (pt: string) =>
    pts.filter((p) => codecOf.get(p) === "RTX" && new RegExp(`(^|;)\\s*apt=${pt}(;|$)`).test(fmtpOf.get(p) ?? ""));
  const first = preferred.flatMap((pt) => [pt, ...rtxFor(pt)]);
  return [...head, ...first, ...pts.filter((p) => !first.includes(p))].join(" ");
}

function setBandwidth(lines: string[], kbps: number) {
  const out = lines.filter((l) => !l.startsWith("b=AS:") && !l.startsWith("b=TIAS:"));
  const c = out.findIndex((l) => l.startsWith("c="));
  out.splice(c >= 0 ? c + 1 : 1, 0, `b=AS:${Math.round(kbps)}`);
  return out;
}

function applyFmtpPatches(lines: string[], patches: Map<string, Record<string, string | number>>, fmtpOf: Map<string, string>) {
  if (!patches.size) return lines;
  const out: string[] = [];
  for (const line of lines) {
    const f = /^a=fmtp:(\d+) (.*)$/.exec(line);
    if (f && patches.has(f[1])) {
      out.push(`a=fmtp:${f[1]} ${mergeParams(f[2], patches.get(f[1])!)}`);
      continue;
    }
    out.push(line);
    const r = /^a=rtpmap:(\d+) /.exec(line);
    if (r && patches.has(r[1]) && !fmtpOf.has(r[1])) out.push(`a=fmtp:${r[1]} ${mergeParams("", patches.get(r[1])!)}`);
  }
  return out;
}

function tuneSection(lines: string[], t: SdpTuning): string[] {
  const kind = lines[0].slice(2, lines[0].indexOf(" "));
  if (kind !== "video" && kind !== "audio") return lines;

  const codecOf = new Map<string, string>();
  const fmtpOf = new Map<string, string>();
  for (const l of lines) {
    const r = /^a=rtpmap:(\d+) ([\w-]+)\//.exec(l);
    if (r) codecOf.set(r[1], r[2].toUpperCase());
    const f = /^a=fmtp:(\d+) (.*)$/.exec(l);
    if (f) fmtpOf.set(f[1], f[2]);
  }

  const patches = new Map<string, Record<string, string | number>>();
  let out = [...lines];

  if (kind === "video") {
    const v = t.video ?? {};
    const hints: Record<string, number> = {};
    if (v.startKbps) hints["x-google-start-bitrate"] = Math.round(v.startKbps);
    if (v.minKbps) hints["x-google-min-bitrate"] = Math.round(v.minKbps);
    if (v.maxKbps) hints["x-google-max-bitrate"] = Math.round(v.maxKbps);
    if (Object.keys(hints).length) {
      for (const [pt, c] of codecOf) if (VIDEO_CODEC_NAMES.has(c)) patches.set(pt, hints);
    }
    if (t.codec) out[0] = reorderPayloads(out[0], codecOf, fmtpOf, t.codec);
    if (v.maxKbps) out = setBandwidth(out, v.maxKbps);
  } else {
    const a = t.audio ?? {};
    const p: Record<string, string | number> = {};
    if (a.stereo) Object.assign(p, { stereo: 1, "sprop-stereo": 1 });
    if (a.maxKbps) p.maxaveragebitrate = Math.round(a.maxKbps * 1000);
    if (Object.keys(p).length) {
      p.useinbandfec = 1;
      for (const [pt, c] of codecOf) if (c === "OPUS") patches.set(pt, p);
    }
  }
  return applyFmtpPatches(out, patches, fmtpOf);
}

export function tuneSdp(sdp: string, tuning: SdpTuning): string {
  const eol = sdp.includes("\r\n") ? "\r\n" : "\n";
  const sections: string[][] = [[]];
  for (const line of sdp.split(eol)) {
    if (line.startsWith("m=")) sections.push([line]);
    else sections.at(-1)!.push(line);
  }
  const [session, ...media] = sections;
  return [session, ...media.map((m) => tuneSection(m, tuning))].flat().join(eol);
}

const clamp = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined;

/** Tuning received from the other side: keep only known fields within sane bounds. */
export function sanitizeTuning(x: unknown): SdpTuning | null {
  if (!x || typeof x !== "object") return null;
  const t = x as SdpTuning;
  const codec = VIDEO_CODECS.includes(t.codec as VideoCodec) ? t.codec : undefined;
  return {
    codec,
    video: t.video && {
      startKbps: clamp(t.video.startKbps, 100, 100_000),
      minKbps: clamp(t.video.minKbps, 50, 50_000),
      maxKbps: clamp(t.video.maxKbps, 100, 200_000),
    },
    audio: t.audio && { stereo: !!t.audio.stereo, maxKbps: clamp(t.audio.maxKbps, 16, 510) },
  };
}
