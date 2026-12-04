import type { NextRequest } from "next/server";

/**
 * Title of a YouTube video, for the queue and the stage caption.
 * YouTube's oEmbed endpoint isn't readable from the browser (no CORS), so it is read here.
 * Only takes a video id, so the server never fetches an arbitrary address.
 */

const VIDEO_ID = /^[\w-]{6,20}$/;

type Result = { title: string | null; author?: string };

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("v") ?? "";
  if (!VIDEO_ID.test(id)) return Response.json({ title: null } satisfies Result, { status: 400 });

  const watchUrl = `https://www.youtube.com/watch?v=${id}`;
  try {
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl)}`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return Response.json({ title: null } satisfies Result, { headers: { "cache-control": "public, max-age=600" } });
    const data = (await res.json()) as { title?: unknown; author_name?: unknown };
    const result: Result = {
      title: typeof data.title === "string" ? data.title.slice(0, 200) : null,
      author: typeof data.author_name === "string" ? data.author_name.slice(0, 100) : undefined,
    };
    return Response.json(result, { headers: { "cache-control": "public, max-age=86400" } });
  } catch {
    return Response.json({ title: null } satisfies Result);
  }
}
