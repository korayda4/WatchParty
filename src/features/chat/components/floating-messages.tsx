"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { cn } from "@/core/lib/cn";
import { Avatar } from "@/core/ui/avatar";
import type { ChatMessage } from "../use-chat";

/** Each message stays on screen this long. */
const LIFETIME_MS = 10_000;
/** Never more than this many at once: a glance, not the whole chat. */
const MAX_VISIBLE = 4;

/** New chat messages float in over the video for ten seconds each, then drift away. */
export function FloatingMessages({
  messages,
  onOpen,
  className,
}: {
  messages: ChatMessage[];
  onOpen?: () => void;
  className?: string;
}) {
  const [now, setNow] = useState(() => Date.now());
  const latestAt = messages.at(-1)?.at ?? 0;

  // Tick only while something is (or just became) visible.
  useEffect(() => {
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t - latestAt > LIFETIME_MS + 500) clearInterval(id);
    }, 500);
    return () => clearInterval(id);
  }, [latestAt]);

  const visible = messages.filter((m) => now - m.at < LIFETIME_MS).slice(-MAX_VISIBLE);

  return (
    <ul className={cn("flex w-72 max-w-[70vw] flex-col items-end gap-1.5", className)}>
      <AnimatePresence initial={false}>
        {visible.map((m) => (
          <motion.li
            key={m.id}
            layout
            initial={{ opacity: 0, x: 24, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 24, transition: { duration: 0.35 } }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
            className="w-full"
          >
            <button
              type="button"
              onClick={onOpen}
              tabIndex={onOpen ? 0 : -1}
              className={cn(
                "material flex w-full items-start gap-2 rounded-md p-2 text-left shadow-float",
                onOpen ? "cursor-pointer" : "cursor-default",
              )}
            >
              <Avatar name={m.name} size="sm" className="rounded-full" />
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] font-semibold text-white/70">{m.mine ? "Sen" : m.name}</span>
                <span className="line-clamp-3 text-[13px] leading-snug wrap-break-word text-white">{m.text}</span>
              </span>
            </button>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}
