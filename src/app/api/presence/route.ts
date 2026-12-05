import { connection, userAgent, type NextRequest } from "next/server";
import { recordPresence, testEnv, type Device } from "@/features/metrics/presence";
import { databaseTag, redact, redis } from "@/features/metrics/redis";

const ID = /^[\w-]{6,64}$/;

const done = () => new Response(null, { status: 204 });

/**
 * Whether this deployment records metrics, checked from a browser. Nothing secret, read per request:
 * - `metrics`: "on" when the Upstash variables are set.
 * - `store`: "ok" when Upstash accepts a write with them, else what it answered.
 * - `db`: a short tag of the database (see `databaseTag`), to compare with `.env.local`'s.
 */
export async function GET() {
  await connection();
  const env = testEnv() ?? "production";
  const status = (body: Record<string, unknown>) => Response.json(body, { headers: { "Cache-Control": "no-store" } });
  if (!redis) return status({ metrics: "off", env });
  let store = "ok";
  try {
    // EXPIRE on a key that never exists: needs write access, changes nothing.
    await redis.pipeline([["EXPIRE", "wp:write-check", 1]]);
  } catch (err) {
    store = redact(err);
  }
  return status({ metrics: "on", env, store, db: await databaseTag() });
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
