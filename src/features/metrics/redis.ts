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

const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;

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
