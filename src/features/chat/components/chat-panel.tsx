"use client";

import { ArrowRight, Close } from "@/core/ui/icons";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { cn } from "@/core/lib/cn";
import { Button } from "@/core/ui/button";
import { Card } from "@/core/ui/card";
import type { ChatMessage } from "../use-chat";
import { LinkActionRows, MessageText, splitLinks, type ChatLinkActions } from "./message-links";

const time = (ts: number) => new Date(ts).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });

export function ChatPanel({
  messages,
  onSend,
  disabled,
  variant = "panel",
  onClose,
  className,
  links,
}: {
  messages: ChatMessage[];
  onSend: (text: string) => void;
  disabled?: boolean;
  /** "Aç" / "Sıraya ekle" under https links. */
  links?: ChatLinkActions;
  variant?: "panel" | "overlay";
  onClose?: () => void;
  className?: string;
}) {
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSend(text);
    setText("");
  };

  return (
    <Card tone={variant === "overlay" ? "material" : "default"} padding="none" className={cn("relative flex min-h-0 flex-col", className)}>
      {onClose && (
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Sohbeti kapat" className="absolute top-1.5 right-1.5 z-10">
          <Close />
        </Button>
      )}

      <div ref={listRef} className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-3 py-3">
        {messages.length === 0 && (
          <p className="m-auto max-w-[22ch] text-center text-[13px] text-subtle">Mesajlar burada görünecek.</p>
        )}
        {messages.map((m, i) => {
          const grouped = i > 0 && messages[i - 1].mine === m.mine && m.ts - messages[i - 1].ts < 60_000;
          const { parts, links: urls } = splitLinks(m.text);
          return (
            <div key={m.id} className={cn("flex max-w-[85%] flex-col", m.mine ? "items-end self-end" : "items-start self-start", !grouped && "mt-2")}>
              {!grouped && (
                <span className="mb-1 px-1 text-[11px] text-subtle">
                  {m.mine ? "Sen" : m.name}, {time(m.ts)}
                </span>
              )}
              <p
                className={cn(
                  "rounded-md px-2.5 py-1.5 text-[13px] leading-snug wrap-break-word whitespace-pre-wrap",
                  m.mine ? "bg-white/16 text-fg" : variant === "overlay" ? "bg-white/8" : "bg-surface-2",
                )}
              >
                <MessageText parts={parts} />
              </p>
              {links && urls.length > 0 && (
                <LinkActionRows links={urls} actions={links} align={m.mine ? "end" : "start"} overlay={variant === "overlay"} />
              )}
            </div>
          );
        })}
      </div>

      <form onSubmit={submit} className="flex items-center gap-2 p-2.5">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={disabled ? "Arkadaşın bağlanınca yazabilirsin" : "Mesaj yaz…"}
          disabled={disabled}
          maxLength={1000}
          className={cn(
            "h-10 min-w-0 flex-1 rounded-md px-3.5 text-[14px] outline-none transition-[background-color,box-shadow] placeholder:text-subtle focus:ring-2 focus:ring-fg/12 disabled:opacity-60",
            variant === "overlay" ? "bg-white/10 focus:bg-white/14" : "bg-surface-2 focus:bg-surface-3",
          )}
        />
        <Button type="submit" variant="primary" size="icon-lg" disabled={disabled || !text.trim()} aria-label="Gönder">
          <ArrowRight weight="bold" />
        </Button>
      </form>
    </Card>
  );
}
