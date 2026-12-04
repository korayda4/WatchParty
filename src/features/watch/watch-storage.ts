/** Who put the current video on: you, or your friend (whose link you got automatically). */
export type SourceOwner = "me" | "friend";

/** Last known playback per room, so a reload resumes where you were. */
export type SavedPlayback = { url: string; time: number; playing: boolean; savedAt: number; by?: SourceOwner };

const key = (roomId: string) => `wf:room:${roomId}:watch`;

export const watchStorage = {
  load(roomId: string): SavedPlayback | null {
    try {
      const raw = localStorage.getItem(key(roomId));
      const v = raw ? (JSON.parse(raw) as SavedPlayback) : null;
      return v && typeof v.url === "string" && typeof v.time === "number" ? v : null;
    } catch {
      return null;
    }
  },
  save(roomId: string, v: Omit<SavedPlayback, "savedAt">) {
    try {
      localStorage.setItem(key(roomId), JSON.stringify({ ...v, savedAt: Date.now() }));
    } catch {
      /* ignore */
    }
  },
  clear(roomId: string) {
    localStorage.removeItem(key(roomId));
  },
};
