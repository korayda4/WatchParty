import type { NextRequest } from "next/server";

/**
 * Tells the client whether a page may be shown in an <iframe>.
 * Browsers only report "refused to connect" inside the frame, so we read the
 * X-Frame-Options / CSP frame-ancestors headers server-side instead.
 */

const PRIVATE_HOST =
  /^(localhost|.*\.local|.*\.internal|0\.0\.0\.0|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?|\[?f[cd][0-9a-f]{2}:)/i;

type Result = { embeddable: boolean | null; reason?: string };

function verdict(headers: Headers): Result {
  const xfo = headers.get("x-frame-options")?.toLowerCase() ?? "";
  if (xfo.includes("deny") || xfo.includes("sameorigin")) return { embeddable: false, reason: "x-frame-options" };

  const csp = headers.get("content-security-policy") ?? "";
  const fa = csp
    .split(";")
    .map((d) => d.trim())
    .find((d) => d.toLowerCase().startsWith("frame-ancestors"));
  if (fa && !/\s\*(\s|$)/.test(fa)) return { embeddable: false, reason: "frame-ancestors" };

  return { embeddable: true };
}

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("url") ?? "";
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return Response.json({ embeddable: null, reason: "invalid-url" } satisfies Result, { status: 400 });
  }
  if (!/^https?:$/.test(url.protocol) || PRIVATE_HOST.test(url.hostname)) {
    return Response.json({ embeddable: null, reason: "blocked-host" } satisfies Result, { status: 400 });
  }

  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(6000),
      headers: {
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36",
        accept: "text/html,*/*",
      },
    });
    void res.body?.cancel();
    return Response.json(verdict(res.headers) satisfies Result, {
      headers: { "cache-control": "public, max-age=600" },
    });
  } catch {
    return Response.json({ embeddable: null, reason: "unreachable" } satisfies Result);
  }
}
