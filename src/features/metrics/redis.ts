/**
 * Minimal Upstash Redis client over its REST API (plain `fetch`, no SDK). Server only.
 *
 * Reads the connection from the environment. Vercel's Upstash integration sets `KV_REST_API_*`;
 * a database made on upstash.com gives `UPSTASH_REDIS_REST_*`. Either works. Without them
 * `redis` is null and metrics are simply off.
 */

export type RedisArg = string | number;
export type RedisCommand = RedisArg[];
export type RedisValue = string | number | null | RedisValue[];

/**
 * A pasted value may carry the variable's name ("UPSTASH_REDIS_REST_URL=…"), quotes or spaces;
 * an empty one counts as unset.
 */
const clean = (v: string | undefined) =>
  v
    ?.trim()
    .replace(/^(?:UPSTASH_REDIS_REST|KV_REST_API)_(?:URL|TOKEN)\s*=\s*/, "")
    .replace(/^["']|["']$/g, "")
    .trim() || undefined;

/** The REST address without a trailing slash; a bare host ("xyz.upstash.io") gets its https://. */
function restUrl(v: string | undefined) {
  const s = clean(v)?.replace(/\/+$/, "");
  if (!s) return undefined;
  return /^[a-z][a-z\d+.-]*:\/\//i.test(s) ? s : `https://${s}`;
}

const url = restUrl(process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL);
const token = clean(process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN);

/** Runs the commands in one round trip, in order; one result per command. Throws on any error. */
async function pipeline(commands: RedisCommand[]): Promise<RedisValue[]> {
  if (!commands.length) return [];
  const res = await fetch(`${url}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(commands.map((c) => c.map(String))),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Upstash ${res.status}: ${await res.text().catch(() => "")}`);
  const out = (await res.json()) as { result?: RedisValue; error?: string }[];
  return out.map((r, i) => {
    if (r.error) throw new Error(`Upstash ${String(commands[i][0])}: ${r.error}`);
    return r.result ?? null;
  });
}

export const redis = url && token ? { pipeline } : null;

/**
 * Short tag of the database the variables point to (a hash of its host, nothing secret), so a
 * deployment's database can be compared with the one in `.env.local`.
 */
export async function databaseTag(): Promise<string | null> {
  if (!url) return null;
  let host: string;
  try {
    host = new URL(url).host;
  } catch {
    return "invalid-url";
  }
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(host)));
  return [...hash.slice(0, 4)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** An error's text with the connection details taken out, safe to show. */
export function redact(err: unknown): string {
  let text = err instanceof Error ? err.message : String(err);
  if (url) text = text.split(url).join("<url>");
  if (token) text = text.split(token).join("<token>");
  return text.slice(0, 200);
}

/** `HGETALL` / `HMGET`-style flat replies → object. */
export function toHash(reply: RedisValue): Record<string, string> {
  const out: Record<string, string> = {};
  if (!Array.isArray(reply)) return out;
  for (let i = 0; i + 1 < reply.length; i += 2) {
    const v = reply[i + 1];
    if (v != null) out[String(reply[i])] = String(v);
  }
  return out;
}

/** `ZRANGE … WITHSCORES` flat reply → [member, score] pairs. */
export function toScored(reply: RedisValue): [string, number][] {
  const out: [string, number][] = [];
  if (!Array.isArray(reply)) return out;
  for (let i = 0; i + 1 < reply.length; i += 2) out.push([String(reply[i]), Number(reply[i + 1])]);
  return out;
}

export const num = (v: RedisValue | undefined) => (v == null ? null : Number(v));
