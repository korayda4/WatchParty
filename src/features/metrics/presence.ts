import { BEAT_MS } from "./constants";
import { num, redis, type RedisArg, type RedisCommand } from "./redis";

/**
 * Who is in which room, kept in Redis from the clients' heartbeats (see `usePresence`).
 *
 * - `wp:live`  zset `<room>|<client>` → last beat. A member older than `ACTIVE_MS` has gone; a room
 *   with no live member is closed.
 * - `wp:rooms` zset room → last activity; `wp:room:<id>` hash: host/guest names, when it was first
 *   opened, when the current (or last) session started, the time of the sessions before it.
 * - `wp:users` zset client → last seen; `wp:user:<id>` hash: name, browser, OS, device, time in rooms.
 *   Rooms and people are forgotten `KEEP_S` (48 h) after they were last seen.
 * - `wp:month:<yyyy-mm>:rooms|users`: how many different rooms / people a month had, kept for good.
 *   HyperLogLogs: they count distinct ids without storing them, so only the numbers remain.
 * - `wp:hours:rooms|users` hash: hour (ms / 3 600 000) → rooms / people active in it. Numbers only,
 *   gone after 48 h.
 *
 * Heartbeats from anywhere but the production deployment (`npm run dev`, previews) are marked as
 * tests: they show on the dashboard with a label, but stay out of the monthly counts kept for good.
 */

/** A client counts as gone when it hasn't beaten for this long (two and a half beats). */
export const ACTIVE_MS = BEAT_MS * 2.5;
/** A room left quiet longer than this starts a new session when someone comes back. */
export const SESSION_GAP_MS = 10 * 60_000;
/** Rooms and people are kept this long after they were last seen. */
export const KEEP_S = 48 * 3600;

export const KEY = {
  live: "wp:live",
  rooms: "wp:rooms",
  users: "wp:users",
  hourRooms: "wp:hours:rooms",
  hourUsers: "wp:hours:users",
  monthRooms: (month: string) => `wp:month:${month}:rooms`,
  monthUsers: (month: string) => `wp:month:${month}:users`,
  room: (id: string) => `wp:room:${id}`,
  user: (id: string) => `wp:user:${id}`,
  userRooms: (id: string) => `wp:user:${id}:rooms`,
} as const;

export const liveMember = (roomId: string, clientId: string) => `${roomId}|${clientId}`;

const MONTH = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit" });
/** "2026-12", by Turkish time. */
export const monthOf = (at: number) => MONTH.format(at).slice(0, 7);
export const HOUR_MS = 3_600_000;
/** Hours since the epoch: the field of the hourly counters. */
export const hourOf = (at: number) => Math.floor(at / HOUR_MS);

export type Device = "desktop" | "mobile" | "tablet" | "other";
/** Where a test heartbeat came from; `null` for the live site. */
export type TestEnv = "local" | "preview" | null;

/** This server's kind of test, from Vercel's environment name (absent outside Vercel). */
export function testEnv(): TestEnv {
  const env = process.env.VERCEL_ENV;
  return env === "production" ? null : env === "preview" ? "preview" : "local";
}

export type Presence = {
  event: "beat" | "leave";
  roomId: string;
  clientId: string;
  name: string;
  role: "host" | "guest";
  browser: string;
  os: string;
  device: Device;
  test: TestEnv;
};

export async function recordPresence(p: Presence, now = Date.now()): Promise<void> {
  if (!redis) return;
  const room = KEY.room(p.roomId);
  const user = KEY.user(p.clientId);
  const member = liveMember(p.roomId, p.clientId);

  // Left (tab closed, "Odadan ayrıl"): out of the live set at once, so a room empties without waiting.
  if (p.event === "leave") {
    await redis.pipeline([
      ["ZREM", KEY.live, member],
      ["HSET", room, "last", now],
      ["ZADD", KEY.users, now, p.clientId],
    ]);
    return;
  }

  const [roomReply, userReply, addedRoom] = await redis.pipeline([
    ["HMGET", room, "created", "started", "last", "month", "hour"],
    ["HMGET", user, "first", "last", "month", "hour"],
    // 1 when this room is new for this person.
    ["SADD", KEY.userRooms(p.clientId), p.roomId],
  ]);
  const [created, started, last, roomMonth, roomHour] = Array.isArray(roomReply) ? roomReply : [];
  const [first, userLast, userMonth, userHour] = Array.isArray(userReply) ? userReply : [];
  const month = monthOf(now);
  const hour = hourOf(now);

  const commands: RedisCommand[] = [];

  const roomFields: RedisArg[] = ["last", now, p.role, p.name, `${p.role}Id`, p.clientId, "test", p.test ?? ""];
  if (created == null) {
    roomFields.push("created", now);
    // A new room now and then is a good moment to forget the ones gone quiet for 48 h.
    const cut = `(${now - KEEP_S * 1000}`;
    commands.push(
      ["ZREMRANGEBYSCORE", KEY.rooms, "-inf", cut],
      ["ZREMRANGEBYSCORE", KEY.users, "-inf", cut],
      ["ZREMRANGEBYSCORE", KEY.live, "-inf", `(${now - ACTIVE_MS}`],
    );
  }
  // Counted once a month (the same room or person again adds nothing); tests are left out.
  if (!p.test && roomMonth !== month) {
    roomFields.push("month", month);
    commands.push(["PFADD", KEY.monthRooms(month), p.roomId]);
  }
  // …and once an hour, for the activity chart.
  if (num(roomHour) !== hour) {
    roomFields.push("hour", hour);
    commands.push(["HINCRBY", KEY.hourRooms, hour, 1], ["EXPIRE", KEY.hourRooms, KEEP_S]);
  }
  const startedAt = num(started);
  const lastAt = num(last);
  if (startedAt == null || lastAt == null || now - lastAt > SESSION_GAP_MS) {
    // A new session: the one before it (if any) moves into the room's past time.
    roomFields.push("started", now);
    commands.push(["HINCRBY", room, "sessions", 1]);
    if (startedAt != null && lastAt != null && lastAt > startedAt) commands.push(["HINCRBY", room, "past", lastAt - startedAt]);
  }
  commands.push(
    ["HSET", room, ...roomFields],
    ["EXPIRE", room, KEEP_S],
    ["ZADD", KEY.rooms, now, p.roomId],
    ["ZADD", KEY.live, now, member],
  );

  const userFields: RedisArg[] = [
    ...["name", p.name, "browser", p.browser, "os", p.os, "device", p.device, "last", now],
    ...["room", p.roomId, "role", p.role, "test", p.test ?? ""],
  ];
  if (first == null) userFields.push("first", now);
  if (!p.test && userMonth !== month) {
    userFields.push("month", month);
    commands.push(["PFADD", KEY.monthUsers(month), p.clientId]);
  }
  if (num(userHour) !== hour) {
    userFields.push("hour", hour);
    commands.push(["HINCRBY", KEY.hourUsers, hour, 1], ["EXPIRE", KEY.hourUsers, KEEP_S]);
  }
  // Time in rooms: the gap since the last beat, when it was a beat of the same stay.
  const userLastAt = num(userLast);
  if (userLastAt != null && now - userLastAt < ACTIVE_MS) commands.push(["HINCRBY", user, "time", now - userLastAt]);
  if (num(addedRoom) === 1) commands.push(["HINCRBY", user, "rooms", 1]);
  commands.push(
    ["HSET", user, ...userFields],
    ["EXPIRE", user, KEEP_S],
    ["EXPIRE", KEY.userRooms(p.clientId), KEEP_S],
    ["ZADD", KEY.users, now, p.clientId],
  );

  await redis.pipeline(commands);
}
