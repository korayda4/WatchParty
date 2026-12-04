"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLatest } from "@/core/hooks/use-latest";
import type { MessageBus } from "@/core/realtime/contracts";
import type { RoomMessage, RoomRole } from "@/features/room/protocol";
import { QUEUE_LIMIT, queueStorage, sanitizeQueue, type QueueItem, type QueueState } from "./queue";
import { parseSource } from "./source";

export type AddResult = "added" | "invalid" | "full";

/**
 * "Up next" list shared by both people. Every change sends the whole list; the list with the
 * higher `rev` wins and on a tie the host's does, so both sides always end up with the same order.
 * Survives reloads (localStorage) and catches up on reconnect like the player does.
 */
export function useWatchQueue(
  bus: MessageBus<RoomMessage>,
  opts: {
    roomId: string;
    connected: boolean;
    role: RoomRole;
    myName: string;
    /** Puts a link on the stage for both (the watch room's `open`). */
    open: (url: string) => boolean;
  },
) {
  const { roomId, connected, role, myName } = opts;
  const isHost = role === "host";
  const [state, setState] = useState<QueueState>(() => queueStorage.load(roomId));
  const stateRef = useRef(state);
  const open = useLatest(opts.open);

  const adopt = useCallback(
    (next: QueueState) => {
      stateRef.current = next;
      setState(next);
      queueStorage.save(roomId, next);
    },
    [roomId],
  );

  const commit = useCallback(
    (items: QueueItem[]) => {
      const next = { items, rev: stateRef.current.rev + 1 };
      adopt(next);
      bus.send({ t: "queue", items, rev: next.rev, host: isHost });
    },
    [adopt, bus, isHost],
  );

  // The friend changed the list.
  useEffect(
    () =>
      bus.on("queue", (m) => {
        const items = sanitizeQueue(m.items);
        if (!items) return;
        const rev = Number(m.rev) || 0;
        const mine = stateRef.current.rev;
        // Same rev = both changed it at once: the host's list stands.
        if (rev < mine || (rev === mine && !m.host)) return;
        adopt({ items, rev });
      }),
    [bus, adopt],
  );

  // (Re)connected: both send theirs; the newer one wins on both sides.
  useEffect(() => {
    if (!connected) return;
    const { items, rev } = stateRef.current;
    bus.send({ t: "queue", items, rev, host: isHost });
  }, [bus, connected, isHost]);

  const add = (input: string): AddResult => {
    const source = parseSource(input);
    if (!source) return "invalid";
    const { items } = stateRef.current;
    if (items.length >= QUEUE_LIMIT) return "full";
    commit([...items, { id: crypto.randomUUID(), url: source.url, by: myName }]);
    return "added";
  };

  const remove = (id: string) => commit(stateRef.current.items.filter((i) => i.id !== id));

  /** New order by id; anything the list gained meanwhile (the friend added it) keeps its place at the end. */
  const reorder = (ids: string[]) => {
    const { items } = stateRef.current;
    const byId = new Map(items.map((i) => [i.id, i]));
    const ordered = ids.map((id) => byId.get(id)).filter((i): i is QueueItem => !!i);
    const rest = items.filter((i) => !ids.includes(i.id));
    const next = [...ordered, ...rest];
    if (next.every((item, n) => item === items[n])) return;
    commit(next);
  };

  /** Plays one item now: it leaves the list and opens for both. */
  const play = (id: string) => {
    const item = stateRef.current.items.find((i) => i.id === id);
    if (!item) return;
    // The link goes out before the shorter list, so the friend switches video first.
    open.current(item.url);
    commit(stateRef.current.items.filter((i) => i.id !== id));
  };

  const playNext = () => {
    const first = stateRef.current.items[0];
    if (first) play(first.id);
  };

  const clear = () => {
    if (stateRef.current.items.length) commit([]);
  };

  return { items: state.items, add, remove, reorder, play, playNext, clear };
}

export type WatchQueue = ReturnType<typeof useWatchQueue>;
