import type { MediaStats, QualityLimitation } from "@/core/realtime/contracts";

export const fmtKbps = (k: number | null | undefined) =>
  k === null || k === undefined ? "—" : k >= 1000 ? `${(k / 1000).toFixed(1)} Mbit/sn` : `${Math.round(k)} kbit/sn`;

export const fmtRes = (w: number | null | undefined, h: number | null | undefined) => (w && h ? `${w}×${h}` : "—");

export const fmtMs = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${Math.round(v)} ms`);

export const fmtPct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `%${v.toFixed(1)}`);

export const fmtFps = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${Math.round(v)} fps`);

export const LIMITATION_LABEL: Record<QualityLimitation, string> = {
  none: "Yok",
  cpu: "İşlemci",
  bandwidth: "Bant genişliği",
  other: "Diğer",
};

export function fmtCodec(s: MediaStats | null | undefined) {
  if (!s?.codec) return "—";
  if (s.hardware === true) return `${s.codec}, donanım`;
  if (s.hardware === false) return `${s.codec}, yazılım`;
  return s.codec;
}

/** One-line summary of a stream sample: "1920×1080, 60 fps, 14.2 Mbit/sn". */
export function fmtStream(s: MediaStats | null | undefined) {
  if (!s || (!s.width && !s.kbps)) return "—";
  return [fmtRes(s.width, s.height), s.fps !== null ? fmtFps(s.fps) : null, fmtKbps(s.kbps)].filter(Boolean).join(", ");
}
