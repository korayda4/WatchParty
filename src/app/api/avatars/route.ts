import type { NextRequest } from "next/server";

/**
 * Photo avatar for one name (a friend's photo instead of their initial).
 *
 * Photos come from the SPECIAL_AVATARS environment variable, never from the repo, so
 * photos of real people stay out of the public source code:
 *   SPECIAL_AVATARS='{"<name, folded>": "<base64 jpeg/png/webp>"}'
 *
 * There is deliberately no way to list them: the client asks about the name it is
 * showing (`?n=<name>`) and gets a photo only if that name matches, so neither the
 * names nor the photos can be discovered without already knowing the name.
 */

const KEY = /^[a-z]{2,40}$/;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
/** Image type from the first bytes of the base64 data. */
const MIME: [prefix: string, type: string][] = [
  ["/9j/", "image/jpeg"],
  ["iVBORw0KGgo", "image/png"],
  ["UklGR", "image/webp"],
];
/** A small avatar is a few KB; anything far larger is a mistake. */
const MAX_BASE64 = 200_000;
const MAX_NAME = 80;

/** Same folding as the client (src/core/ui/avatar.tsx): Turkish lower case, letters only, stretched letters collapsed. */
const fold = (name: string) =>
  name
    .toLocaleLowerCase("tr-TR")
    .normalize("NFD")
    .replace(/[^a-z]/g, "")
    .replace(/(.)\1+/g, "$1");

let photos: [key: string, dataUrl: string][] | null = null;

function readPhotos() {
  if (photos) return photos;
  photos = [];
  const raw = process.env.SPECIAL_AVATARS;
  if (!raw) return photos;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return photos;
  }
  if (!parsed || typeof parsed !== "object") return photos;
  for (const [key, value] of Object.entries(parsed)) {
    if (!KEY.test(key) || typeof value !== "string" || value.length > MAX_BASE64) continue;
    const data = value.replace(/\s/g, "");
    const type = MIME.find(([prefix]) => data.startsWith(prefix))?.[1];
    if (type && BASE64.test(data)) photos.push([key, `data:${type};base64,${data}`]);
  }
  return photos;
}

export function GET(req: NextRequest) {
  const name = fold((req.nextUrl.searchParams.get("n") ?? "").slice(0, MAX_NAME));
  const photo = name ? (readPhotos().find(([key]) => name.includes(key))?.[1] ?? null) : null;
  // A photo is kept for a day. "No photo" is never kept: it may only mean the list was
  // empty when asked (variable added later), and must not hide the photo once it is there.
  const cache = photo ? "public, max-age=86400, s-maxage=86400" : "no-store";
  return Response.json({ photo }, { headers: { "Cache-Control": cache } });
}
