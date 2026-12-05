import { connection, userAgent, type NextRequest } from "next/server";
import { recordPresence, testEnv, type Device } from "@/features/metrics/presence";
import { redis } from "@/features/metrics/redis";

const ID = /^[\w-]{6,64}$/;

const done = () => new Response(null, { status: 204 });

/**
 * Whether this deployment records metrics (the Upstash variables are set), so it can be checked
 * from a browser: `{"metrics":"on","env":"production"}`. Nothing secret, read per request.
 */
export async function GET() {
  await connection();
  return Response.json(
    { metrics: redis ? "on" : "off", env: testEnv() ?? "production" },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** Room heartbeats from `usePresence`. Always answers 204: metrics never get in the room's way. */
export async function POST(request: NextRequest) {
  if (!redis) return done();
  const ua = userAgent(request);
  if (ua.isBot) return done();

  let body: unknown;
  try {
    // Beacons arrive as text/plain.
    body = JSON.parse(await request.text());
  } catch {
    return done();
  }
  const { e, r, c, n, role } = (body ?? {}) as Record<string, unknown>;
  const name = typeof n === "string" ? n.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 40) : "";
  if (
    (e !== "beat" && e !== "leave") ||
    typeof r !== "string" ||
    !ID.test(r) ||
    typeof c !== "string" ||
    !ID.test(c) ||
    (role !== "host" && role !== "guest") ||
    !name
  )
    return done();

  const type = ua.device.type;
  const device: Device = !type ? "desktop" : type === "mobile" || type === "tablet" ? type : "other";
  const major = ua.browser.version?.split(".")[0];

  try {
    await recordPresence({
      event: e,
      roomId: r,
      clientId: c,
      name,
      role,
      browser: [ua.browser.name ?? "Bilinmiyor", major].filter(Boolean).join(" "),
      os: [ua.os.name ?? "Bilinmiyor", ua.os.version].filter(Boolean).join(" "),
      device,
      test: testEnv(),
    });
  } catch (err) {
    console.error("[presence]", err);
  }
  return done();
}
