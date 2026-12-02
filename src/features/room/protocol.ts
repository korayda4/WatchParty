import type { MediaStats } from "@/core/realtime/contracts";

/** Fixes for a struggling stream. Each runs on the side that can apply it (see connection-health). */
export type StreamFix = "restart" | "raise-buffer" | "hardware-codec" | "lower-fps" | "priority-detail" | "lower-quality";

/** What each side periodically reports about its media, so both see the whole picture. */
export type HealthReport = {
  voice: MediaStats | null;
  screen: MediaStats | null;
  /** Freezes seen while watching the shared screen over the last few seconds. */
  recentFreezes: number;
  /** Consecutive samples in which the sharer's encoder was CPU-limited. */
  cpuStreak: number;
  /** Round-trip time as this side measures it (shown next to the person's name). */
  pingMs: number | null;
};

/** App messages exchanged between the two peers once they're in the room. */
export type RoomMessage =
  // chat
  | { t: "chat"; id: string; name: string; text: string; ts: number }
  // watch
  | { t: "source"; url: string }
  | { t: "sync"; playing: boolean; time: number }
  | { t: "watch-state"; url: string | null; playing: boolean; time: number; fresh: boolean }
  | { t: "countdown" }
  // voice + screen share
  | { t: "media-state"; mic: boolean }
  | { t: "screen-end" }
  // stream quality
  | { t: "caps"; decode: unknown }
  | { t: "health"; report: unknown }
  | { t: "fix-request"; fix: StreamFix }
  // local-only: emitted by the transport when the other person drops
  | { t: "peer-left" };

/** Transport-internal messages (handshake + latency). Features never see these. */
export type HandshakeMessage =
  | { t: "hs-hello"; name: string; clientId: string; nonce: string; hasCredential: boolean }
  | { t: "hs-challenge"; nonce: string; proof: string }
  | { t: "hs-auth"; proof: string }
  | { t: "hs-pending" }
  | { t: "hs-welcome"; name: string; secret?: string }
  | { t: "hs-rejected" }
  /** Someone else is already in the room (it holds two people). */
  | { t: "hs-full" }
  /** The same person joined again from another tab; this older connection is retired. */
  | { t: "hs-replaced" }
  | { t: "ping"; at: number }
  | { t: "pong"; at: number };

export type RoomRole = "host" | "guest";

export type RoomStatus =
  | "starting"
  | "waiting-guest" // host: online, nobody connected
  | "authenticating" // guest: proving a stored credential
  | "waiting-approval" // guest: host hasn't accepted yet
  | "host-offline" // guest: host not reachable, retrying
  | "connected"
  | "rejected"
  | "full" // guest: two people are already in the room
  | "replaced" // guest: this person opened the room in another tab
  | "error";

export type RoomState = {
  status: RoomStatus;
  role: RoomRole;
  remoteName: string | null;
  pendingRequest: { name: string } | null;
  error: string | null;
  /** Has been connected at least once in this page session (drops then show as "reconnecting"). */
  everConnected: boolean;
};
