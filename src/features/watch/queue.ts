import { parseSource } from "./source";

/** One link waiting its turn. `by` is the name of whoever added it. */
export type QueueItem = { id: string; url: string; by: string };

/** The list plus a counter that grows with every change, so the two sides can tell which list is newer. */
export type QueueState = { items: QueueItem[]; rev: number };

export const QUEUE_LIMIT = 100;

const EMPTY: QueueState = { items: [], rev: 0 };

/** Checks a list that came from the friend (or from storage); drops anything that isn't a usable link. */
export function sanitizeQueue(raw: unknown): QueueItem[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const out: QueueItem[] = [];
  for (const entry of raw.slice(0, QUEUE_LIMIT)) {
    if (!entry || typeof entry !== "object") continue;
    const { id, url, by } = entry as Record<string, unknown>;
    if (typeof id !== "string" || !id || typeof url !== "string" || seen.has(id)) continue;
    const source = parseSource(url);
    if (!source) continue;
    seen.add(id);
    out.push({ id: id.slice(0, 64), url: source.url, by: typeof by === "string" ? by.slice(0, 40) : "" });
  }
  return out;
}

const key = (roomId: string) => `wf:room:${roomId}:queue`;

/** The queue per room, so a reload keeps it. */
export const queueStorage = {
  load(roomId: string): QueueState {
    try {
      const raw = localStorage.getItem(key(roomId));
      if (!raw) return EMPTY;
      const saved = JSON.parse(raw) as { items?: unknown; rev?: unknown };
      const items = sanitizeQueue(saved.items);
      return items ? { items, rev: Number(saved.rev) || 0 } : EMPTY;
    } catch {
      return EMPTY;
    }
  },
  save(roomId: string, state: QueueState) {
    try {
      localStorage.setItem(key(roomId), JSON.stringify(state));
    } catch {
      /* quota / private mode */
    }
  },
};
