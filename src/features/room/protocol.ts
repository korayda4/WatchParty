import type { MediaStats } from "@/core/realtime/contracts";

/** Fixes for a struggling stream. Each runs on the side that can apply it (see connection-health). */
export type StreamFix = "restart" | "raise-buffer" | "hardware-codec" | "lower-fps" | "priority-detail" | "lower-quality";

/** Camera part of a health report. Informational for the UI; never raises warnings. */
export type CameraReport = {
  /** The camera this side sends: ladder step (0 = best), paused by the network, and how it leaves. */
  out: { level: number; paused: boolean; stats: MediaStats | null } | null;
  /** The friend's camera as it arrives on this side. */
  in: MediaStats | null;
};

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
  /** Absent in reports from versions without a camera. */
  camera?: CameraReport | null;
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
  // watch queue: the whole list on every change. `rev` orders changes; on a tie the host's list wins.
  | { t: "queue"; items: unknown; rev: number; host: boolean }
  // voice + screen share
  | { t: "media-state"; mic: boolean }
  | { t: "screen-end" }
  // camera: sent on connect (also when off, which tells the friend this version has a camera) and on every change.
  // `paused`: on, but the network can't carry it right now, so nothing is sent.
  | { t: "camera-state"; on: boolean; paused: boolean }
  // stream quality
  | { t: "caps"; decode: unknown }
  | { t: "health"; report: unknown }
  | { t: "fix-request"; fix: StreamFix }
  // room mode & multiplayer games
  | { t: "room-mode"; mode: "watch" | "games"; rev: number; host: boolean; by?: string; sync?: boolean }
  | { t: "game-select"; gameId: string | null; difficulty?: "easy" | "medium" | "hard"; rev: number; host: boolean; sync?: boolean }
  | { t: "game-state"; gameId: string; seq: number; state: unknown }
  | { t: "game-action"; gameId: string; action: unknown }
  | { t: "game-input"; gameId: string; input: unknown }
  | { t: "game-rematch"; gameId: string; ready: boolean }
  | { t: "game-scores"; scores: unknown; rev: number; host: boolean }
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
