"use client";

import { useCallback, useEffect, useState } from "react";
import { useLatest } from "@/core/hooks/use-latest";
import type { MessageBus, MessageOf } from "@/core/realtime/contracts";
import type { RoomMessage } from "@/features/room/protocol";

/** `at` is when it arrived here (local clock), so lifetimes don't depend on the other computer's clock. */
export type ChatMessage = MessageOf<RoomMessage, "chat"> & { mine: boolean; at: number };

const MAX_LEN = 1000;

export function useChat(
  bus: MessageBus<RoomMessage>,
  myName: string,
  opts: { onIncoming?: (m: ChatMessage) => void } = {},
) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const onIncoming = useLatest(opts.onIncoming);

  useEffect(
    () =>
      bus.on("chat", (m) => {
        const msg: ChatMessage = {
          ...m,
          name: String(m.name).slice(0, 40),
          text: String(m.text).slice(0, MAX_LEN),
          mine: false,
          at: Date.now(),
        };
        setMessages((prev) => [...prev, msg]);
        onIncoming.current?.(msg);
      }),
    [bus, onIncoming],
  );

  const send = useCallback(
    (text: string) => {
      const clean = text.trim().slice(0, MAX_LEN);
      if (!clean) return;
      const msg = { t: "chat" as const, id: crypto.randomUUID(), name: myName, text: clean, ts: Date.now() };
      bus.send(msg);
      setMessages((prev) => [...prev, { ...msg, mine: true, at: Date.now() }]);
    },
    [bus, myName],
  );

  return { messages, send };
}
