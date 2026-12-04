"use client";

import type { ReactNode } from "react";
import { cn } from "@/core/lib/cn";
import { Avatar } from "@/core/ui/avatar";
import { Accordion } from "@/core/ui/accordion";
import { Card } from "@/core/ui/card";
import { MicOff, SignalFull, SignalLow, SignalMedium, VideoCamera } from "@/core/ui/icons";
import { isSpeaking } from "../use-audio-level";

export type VoiceParticipant = {
  name: string;
  micOn: boolean;
  level: number;
  /** Shown under the name, e.g. "Bağlanıyor". */
  note?: string;
  /** Round-trip time as this person measures it; null while unknown. */
  pingMs?: number | null;
  /** Their camera is on. */
  camera?: boolean;
};

function pingMeta(ms: number) {
  if (ms < 100) return { Icon: SignalFull, tone: "text-success" };
  if (ms < 250) return { Icon: SignalMedium, tone: "text-warning" };
  return { Icon: SignalLow, tone: "text-danger" };
}

/** Right-aligned ping readout: bars coloured by quality + milliseconds. */
function Ping({ ms, className }: { ms: number | null | undefined; className?: string }) {
  if (ms === null || ms === undefined) return null;
  const { Icon, tone } = pingMeta(ms);
  return (
    <span className={cn("flex shrink-0 items-center gap-1 text-xs tabular-nums", className)} title="Ping (gidiş-dönüş gecikmesi)">
      <Icon weight="bold" className={cn("size-3.5", tone)} />
      {Math.round(ms)} ms
    </span>
  );
}

/** Avatar with a ring that lights up while the person talks, and a badge when muted. */
function Speaker({ p, size }: { p: VoiceParticipant; size: "sm" | "md" }) {
  const speaking = p.micOn && isSpeaking(p.level);
  return (
    <span className="relative inline-flex shrink-0">
      <span
        className={cn(
          "rounded-md p-0.5 ring-2 transition-[box-shadow,--tw-ring-color] duration-100",
          speaking ? "ring-success" : "ring-transparent",
        )}
      >
        <Avatar name={p.name} size={size} />
      </span>
      {!p.micOn && (
        <span className="absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-sm bg-danger text-white">
          <MicOff weight="bold" className="size-2.5" aria-label="Mikrofon kapalı" />
        </span>
      )}
    </span>
  );
}

/** Sidebar card listing both people in the voice chat. */
export function VoicePanel({
  me,
  friend,
  emptySlot,
  className,
}: {
  me: VoiceParticipant;
  friend: VoiceParticipant | null;
  emptySlot?: ReactNode;
  className?: string;
}) {
  return (
    <Card padding="none" className={className}>
      <Accordion title="Sesli sohbet" meta={`${friend ? 2 : 1} kişi`} defaultOpen>
        <ul className="flex flex-col gap-1 px-2 pb-2">
          <Row p={me} label={`${me.name} (sen)`} />
          {friend ? (
            <Row p={friend} label={friend.name} />
          ) : (
            <li className="flex min-h-12 items-center gap-3 rounded-md border border-dashed border-line px-2.5 text-[13px] text-muted">
              {emptySlot ?? "Arkadaşın bekleniyor"}
            </li>
          )}
        </ul>
      </Accordion>
    </Card>
  );
}

function Row({ p, label }: { p: VoiceParticipant; label: string }) {
  return (
    <li className="flex items-center gap-3 rounded-md px-2.5 py-2">
      <Speaker p={p} size="md" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium">{label}</div>
        <div className="text-xs text-muted">{p.note ?? (p.micOn ? (isSpeaking(p.level) ? "Konuşuyor" : "Dinliyor") : "Sessizde")}</div>
      </div>
      {p.camera && <VideoCamera weight="fill" className="size-3.5 shrink-0 text-muted" aria-label="Kamera açık" />}
      <Ping ms={p.pingMs} className="text-muted" />
    </li>
  );
}
