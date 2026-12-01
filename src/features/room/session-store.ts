import type { RoomRole } from "./protocol";

/**
 * Per-browser persistence for rooms and credentials (localStorage).
 *
 * - Every browser has a stable random client id.
 * - When the host approves a guest, the host mints a secret and hands it to the
 *   guest over the encrypted data channel. Both sides store it.
 * - On reconnect the secret is never sent again: both sides prove they know it
 *   with HMAC challenge-response (see PeerRoom).
 */

type GuestGrant = { name: string; secret: string; grantedAt: number };

export type RoomRecord = {
  role: RoomRole;
  name: string;
  /** Finished the lobby → a reload goes straight back into the room. */
  joined: boolean;
  /** Guest: credential received from the host. */
  secret?: string;
  /** Host: approved guests by client id. */
  guests?: Record<string, GuestGrant>;
};

const NAME_KEY = "wf:name";
const CLIENT_KEY = "wf:client-id";
const roomKey = (id: string) => `wf:room:${id}`;
const legacyHostKey = (id: string) => `wf:host:${id}`;

const hasStorage = () => typeof window !== "undefined" && !!window.localStorage;

function read<T>(key: string): T | null {
  if (!hasStorage()) return null;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export const sessionStore = {
  clientId(): string {
    let id = hasStorage() ? localStorage.getItem(CLIENT_KEY) : null;
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(CLIENT_KEY, id);
    }
    return id;
  },

  getName: () => (hasStorage() ? (localStorage.getItem(NAME_KEY) ?? "") : ""),
  setName: (name: string) => localStorage.setItem(NAME_KEY, name.trim().slice(0, 40)),

  getRoom(roomId: string): RoomRecord | null {
    const rec = read<RoomRecord>(roomKey(roomId));
    if (rec) return rec;
    // Rooms created by the first version only stored a host flag.
    if (hasStorage() && localStorage.getItem(legacyHostKey(roomId)) === "1") {
      return { role: "host", name: sessionStore.getName(), joined: false };
    }
    return null;
  },

  updateRoom(roomId: string, patch: Partial<RoomRecord>) {
    const current = sessionStore.getRoom(roomId) ?? { role: "guest" as RoomRole, name: "", joined: false };
    localStorage.setItem(roomKey(roomId), JSON.stringify({ ...current, ...patch }));
  },

  createHostRoom(roomId: string) {
    sessionStore.updateRoom(roomId, { role: "host", name: sessionStore.getName(), joined: false, guests: {} });
  },
};

/** What PeerRoom needs to authenticate; implemented on top of sessionStore. */
export interface RoomCredentials {
  readonly clientId: string;
  guestSecret(): string | null;
  saveGuestSecret(secret: string): void;
  findGuest(clientId: string): { name: string; secret: string } | null;
  saveGuest(clientId: string, name: string, secret: string): void;
}

export function roomCredentials(roomId: string): RoomCredentials {
  return {
    clientId: sessionStore.clientId(),
    guestSecret: () => sessionStore.getRoom(roomId)?.secret ?? null,
    saveGuestSecret: (secret) => sessionStore.updateRoom(roomId, { secret }),
    findGuest: (clientId) => sessionStore.getRoom(roomId)?.guests?.[clientId] ?? null,
    saveGuest: (clientId, name, secret) => {
      const guests = sessionStore.getRoom(roomId)?.guests ?? {};
      sessionStore.updateRoom(roomId, { guests: { ...guests, [clientId]: { name, secret, grantedAt: Date.now() } } });
    },
  };
}
