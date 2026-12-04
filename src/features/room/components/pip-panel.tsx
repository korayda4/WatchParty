"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/core/lib/cn";
import { Button } from "@/core/ui/button";
import { ArrowRight, Mic, MicOff, VideoCamera, VideoCameraSlash } from "@/core/ui/icons";
import { VoiceOverlay } from "@/features/call/components/voice-overlay";
import type { VoiceParticipant } from "@/features/call/components/voice-presence";
import type { ChatMessage } from "@/features/chat/use-chat";

/** How many recent messages the mini window keeps on screen. */
const RECENT = 6;

/**
 * Contents of the always-on-top mini window: who's talking, the last few
 * messages, a reply box and the mic. Rendered into the PiP document via a portal.
 */
export function PipPanel({
  pipWindow,
  people,
  messages,
  onSend,
  mic,
  camera,
  connected,
}: {
  pipWindow: Window;
  people: VoiceParticipant[];
  messages: ChatMessage[];
  onSend: (text: string) => void;
  mic: { on: boolean; onToggle: () => void; disabled?: boolean };
  camera?: { on: boolean; onToggle: () => void; disabled?: boolean };
  connected: boolean;
}) {
  const [text, setText] = useState("");
  const listRef = useRef<HTMLUListElement>(null);
  const recent = messages.slice(-RECENT);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages.length]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSend(text);
    setText("");
  };

  return createPortal(
    <div className="flex h-full flex-col gap-3 bg-bg p-3 text-fg">
      <VoiceOverlay people={people} />

      <ul ref={listRef} className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto">
        {recent.length === 0 && <li className="m-auto text-xs text-subtle">Mesajlar burada görünecek.</li>}
        {recent.map((m) => (
          <li key={m.id} className={cn("max-w-[90%] rounded-md px-2.5 py-1.5 text-[13px]", m.mine ? "self-end bg-white/14" : "self-start bg-surface-2")}>
            {!m.mine && <span className="block text-[11px] font-semibold text-muted">{m.name}</span>}
            <span className="wrap-break-word">{m.text}</span>
          </li>
        ))}
      </ul>

      <form onSubmit={submit} className="flex items-center gap-2">
        <Button
          type="button"
          size="icon-lg"
          variant={mic.on ? "secondary" : "danger-soft"}
          onClick={mic.onToggle}
          disabled={mic.disabled}
          aria-label={mic.on ? "Mikrofonu kapat" : "Mikrofonu aç"}
        >
          {mic.on ? <Mic /> : <MicOff />}
        </Button>
        {camera && (
          <Button
            type="button"
            size="icon-lg"
            variant="secondary"
            pressed={camera.on}
            onClick={camera.onToggle}
            disabled={camera.disabled}
            aria-label={camera.on ? "Kamerayı kapat" : "Kamerayı aç"}
          >
            {camera.on ? <VideoCamera weight="fill" /> : <VideoCameraSlash />}
          </Button>
        )}
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={!connected}
          maxLength={1000}
          placeholder={connected ? "Mesaj yaz…" : "Arkadaşın bağlı değil"}
          className="h-10 min-w-0 flex-1 rounded-md bg-surface-2 px-3 text-[13px] outline-none placeholder:text-subtle focus:ring-2 focus:ring-fg/12 disabled:opacity-60"
        />
        <Button type="submit" variant="primary" size="icon-lg" disabled={!connected || !text.trim()} aria-label="Gönder">
          <ArrowRight weight="bold" />
        </Button>
      </form>
    </div>,
    pipWindow.document.body,
  );
}
