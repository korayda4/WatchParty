"use client";

import { ArrowUp, Close } from "@/core/ui/icons";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { cn } from "@/core/lib/cn";
import { Button } from "@/core/ui/button";
import { Card, CardHeader, CardTitle } from "@/core/ui/card";
import type { ChatMessage } from "../use-chat";

const time = (ts: number) => new Date(ts).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });

export function ChatPanel({
  messages,
  onSend,
  disabled,
  variant = "panel",
  onClose,
  className,
}: {
  messages: ChatMessage[];
  onSend: (text: string) => void;
  disabled?: boolean;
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
    <Card tone={variant === "overlay" ? "material" : "default"} padding="none" className={cn("flex min-h-0 flex-col", className)}>
      <CardHeader className={cn(variant === "overlay" && "border-white/10")}>
        <CardTitle>Sohbet</CardTitle>
        {onClose && (
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Sohbeti kapat">
            <Close />
          </Button>
        )}
      </CardHeader>

      <div ref={listRef} className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-3 py-3">
        {messages.length === 0 && (
          <p className="m-auto max-w-[22ch] text-center text-[13px] text-subtle">Mesajlar burada görünecek.</p>
        )}
        {messages.map((m, i) => {
          const grouped = i > 0 && messages[i - 1].mine === m.mine && m.ts - messages[i - 1].ts < 60_000;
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
                  m.mine ? "bg-accent text-white" : variant === "overlay" ? "bg-white/12" : "bg-surface-3",
                )}
              >
                {m.text}
              </p>
            </div>
          );
        })}
      </div>

      <form onSubmit={submit} className={cn("flex gap-2 border-t p-2.5", variant === "overlay" ? "border-white/10" : "border-line")}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={disabled ? "Arkadaşın bağlanınca yazabilirsin" : "Mesaj"}
          disabled={disabled}
          maxLength={1000}
          className="h-8 min-w-0 flex-1 rounded-md bg-transparent px-2 text-[13px] outline-none placeholder:text-subtle disabled:opacity-60"
        />
        <Button type="submit" variant="primary" size="icon" disabled={disabled || !text.trim()} aria-label="Gönder">
          <ArrowUp />
        </Button>
      </form>
    </Card>
  );
}
