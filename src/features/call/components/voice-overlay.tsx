"use client";

import { cn } from "@/core/lib/cn";
import { Avatar } from "@/core/ui/avatar";
import { MicOff } from "@/core/ui/icons";
import { useTalking } from "../use-talking";
import type { VoiceParticipant } from "./voice-presence";

/** Short hold so the glow doesn't blink between syllables. */
const SPEAK_HOLD_MS = 350;

function Row({ p }: { p: VoiceParticipant }) {
  const speaking = useTalking([p.micOn ? p.level : 0], SPEAK_HOLD_MS);
  return (
    <li className={cn("flex items-center gap-2 transition-opacity duration-150", speaking ? "opacity-100" : "opacity-55")}>
      <span
        className={cn(
          "relative flex rounded-full ring-2 transition-[box-shadow,--tw-ring-color] duration-150",
          speaking ? "shadow-[0_0_14px_rgb(48_209_88/0.55)] ring-success" : "ring-black/40",
        )}
      >
        <Avatar name={p.name} size="sm" className="size-7 rounded-full text-xs" />
        {!p.micOn && (
          <span className="absolute -right-1 -bottom-1 flex size-3.5 items-center justify-center rounded-full bg-danger text-white ring-2 ring-black/60">
            <MicOff weight="bold" className="size-2" aria-label="Mikrofon kapalı" />
          </span>
        )}
      </span>
      <span
        className={cn(
          "max-w-40 truncate rounded-md bg-black/60 px-2 py-0.5 text-xs font-semibold backdrop-blur-sm transition-colors",
          speaking ? "text-white" : "text-white/80",
        )}
      >
        {p.name}
      </span>
    </li>
  );
}

/**
 * Discord-style voice overlay: everyone in the call as avatar + name,
 * lit with a green glow while they talk, dimmed while quiet.
 */
export function VoiceOverlay({ people, className }: { people: VoiceParticipant[]; className?: string }) {
  return (
    <ul aria-label="Sesli sohbet" className={cn("flex flex-col gap-1.5", className)}>
      {people.map((p, i) => (
        <Row key={i} p={p} />
      ))}
    </ul>
  );
}
