"use client";

import { useEffect, useState } from "react";
import { Avatar } from "@/core/ui/avatar";
import type { ChatMessage } from "../use-chat";

const VISIBLE_MS = 4500;

/** Shows the latest incoming message briefly while the chat is hidden. */
export function ChatToast({ message, onOpen }: { message: ChatMessage | null; onOpen: () => void }) {
  const [hiddenId, setHiddenId] = useState<string | null>(null);

  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => setHiddenId(message.id), VISIBLE_MS);
    return () => clearTimeout(id);
  }, [message]);

  if (!message || hiddenId === message.id) return null;

  return (
    <button
      type="button"
      onClick={onOpen}
      className="material flex max-w-xs cursor-pointer items-start gap-2.5 rounded-md p-2.5 text-left shadow-float"
    >
      <Avatar name={message.name} size="sm" />
      <span className="min-w-0">
        <span className="block text-[11px] font-medium text-white/70">{message.name}</span>
        <span className="line-clamp-2 text-[13px] text-white">{message.text}</span>
      </span>
    </button>
  );
}
