"use client";

import { Badge, type BadgeProps } from "@/core/ui/badge";
import type { RoomState } from "../protocol";
import { useRoomState } from "../room-context";

function describe(s: RoomState): { tone: BadgeProps["tone"]; text: string } {
  switch (s.status) {
    case "connected":
      return { tone: "success", text: s.remoteName ?? "Bağlı" };
    case "waiting-guest":
      return { tone: "neutral", text: "Arkadaşın yok" };
    case "waiting-approval":
      return { tone: "warning", text: "Onay bekleniyor" };
    case "authenticating":
      return { tone: "neutral", text: "Doğrulanıyor" };
    case "host-offline":
      return { tone: "warning", text: "Yeniden bağlanıyor" };
    case "rejected":
    case "error":
      return { tone: "danger", text: "Bağlantı yok" };
    default:
      return { tone: "neutral", text: "Bağlanıyor" };
  }
}

export function RoomStatusBadge({ className }: { className?: string }) {
  const state = useRoomState();
  const { tone, text } = describe(state);
  return (
    <Badge tone={tone} dot className={className} title={state.error ?? undefined}>
      {text}
    </Badge>
  );
}
