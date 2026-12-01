export type VideoSource =
  | { kind: "youtube"; url: string; videoId: string }
  | { kind: "file"; url: string; hls: boolean }
  | { kind: "iframe"; url: string };

const FILE_EXT = /\.(mp4|webm|ogg|ogv|mov|m4v|mkv)$/i;
const HLS_EXT = /\.m3u8$/i;

function youtubeId(u: URL): string | null {
  const host = u.hostname.replace(/^www\.|^m\./, "");
  if (host === "youtu.be") return u.pathname.slice(1) || null;
  if (!host.endsWith("youtube.com") && !host.endsWith("youtube-nocookie.com")) return null;
  if (u.searchParams.get("v")) return u.searchParams.get("v");
  const m = u.pathname.match(/^\/(embed|shorts|live|v)\/([\w-]+)/);
  return m?.[2] ?? null;
}

/** Accepts a URL or a pasted `<iframe src="…">` snippet. */
export function parseSource(input: string): VideoSource | null {
  let raw = input.trim();
  const iframeSrc = raw.match(/<iframe[^>]*\ssrc=["']([^"']+)["']/i);
  if (iframeSrc) raw = iframeSrc[1];
  if (raw.startsWith("//")) raw = `https:${raw}`;
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;

  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }

  const ytId = youtubeId(u);
  if (ytId) return { kind: "youtube", url: u.href, videoId: ytId };
  if (HLS_EXT.test(u.pathname)) return { kind: "file", url: u.href, hls: true };
  if (FILE_EXT.test(u.pathname)) return { kind: "file", url: u.href, hls: false };
  return { kind: "iframe", url: u.href };
}

export const sourceInfo: Record<VideoSource["kind"], { title: string; sync: string }> = {
  youtube: { title: "YouTube", sync: "Oynatma ikinizde otomatik senkron" },
  file: { title: "Video dosyası", sync: "Oynatma ikinizde otomatik senkron" },
  iframe: { title: "Gömülü site", sync: "Başlatmak için 3-2-1 kullanın" },
};

export function displayHost(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
