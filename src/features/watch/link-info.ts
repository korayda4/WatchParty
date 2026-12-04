"use client";

import { useEffect, useSyncExternalStore } from "react";
import { displayHost, parseSource, type VideoSource } from "./source";

/** YouTube titles by video id; null = asked, none came back. */
const titles = new Map<string, string | null>();
const pending = new Set<string>();
const listeners = new Set<() => void>();

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

function requestTitle(videoId: string) {
  if (titles.has(videoId) || pending.has(videoId)) return;
  pending.add(videoId);
  fetch(`/api/link-title?v=${encodeURIComponent(videoId)}`)
    .then((r) => (r.ok ? (r.json() as Promise<{ title?: unknown }>) : null))
    .then((d) => titles.set(videoId, typeof d?.title === "string" ? d.title : null))
    .catch(() => titles.set(videoId, null))
    .finally(() => {
      pending.delete(videoId);
      listeners.forEach((l) => l());
    });
}

export type LinkInfo = {
  title: string;
  /** Where it's from: "YouTube", or the site's host. */
  site: string;
  /** Small preview picture (YouTube only). */
  thumb: string | null;
  kind: VideoSource["kind"];
};

function fileName(url: string) {
  try {
    const last = new URL(url).pathname.split("/").filter(Boolean).pop();
    return last ? decodeURIComponent(last) : null;
  } catch {
    return null;
  }
}

/** Title, site and thumbnail for a link: YouTube's real title once it has loaded, otherwise from the address. */
export function useLinkInfo(input: string | VideoSource | null): LinkInfo | null {
  const source = typeof input === "string" ? parseSource(input) : input;
  const videoId = source?.kind === "youtube" ? source.videoId : null;

  useEffect(() => {
    if (videoId) requestTitle(videoId);
  }, [videoId]);
  const ytTitle = useSyncExternalStore(
    subscribe,
    () => (videoId ? (titles.get(videoId) ?? null) : null),
    () => null,
  );

  if (!source) return null;
  if (source.kind === "youtube") {
    return {
      title: ytTitle ?? "YouTube videosu",
      site: "YouTube",
      thumb: `https://i.ytimg.com/vi/${source.videoId}/mqdefault.jpg`,
      kind: source.kind,
    };
  }
  const host = displayHost(source.url);
  if (source.kind === "file") return { title: fileName(source.url) ?? host, site: host, thumb: null, kind: source.kind };
  return { title: host, site: source.url.replace(/^https?:\/\/(www\.)?/, ""), thumb: null, kind: source.kind };
}
