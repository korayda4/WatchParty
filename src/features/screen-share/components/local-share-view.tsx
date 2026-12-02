"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/core/lib/cn";
import { Button } from "@/core/ui/button";

/**
 * The sharer watches their own share here, full size, exactly as the friend sees it,
 * so the room's overlays (who's talking, new messages) sit on the film for both of them.
 * The sound comes from the shared tab itself, so this picture stays muted.
 */
export function LocalShareView({
  stream,
  onStop,
  outgoing,
  controlsHidden,
}: {
  stream: MediaStream;
  onStop: () => void;
  /** Live summary of what we send, e.g. "2560×1440, 60 fps, 26 Mbit/sn, H264 donanım". */
  outgoing?: string;
  controlsHidden?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const hasAudio = stream.getAudioTracks().length > 0;

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.srcObject = stream;
    void v.play().catch(() => {});
  }, [stream]);

  return (
    <div className="relative size-full">
      <video ref={ref} autoPlay playsInline muted className="size-full bg-black object-contain" />
      <div
        className={cn(
          "material absolute bottom-3 left-3 flex max-w-[calc(100%-1.5rem)] items-center gap-2.5 rounded-md py-1 pr-1 pl-2.5 transition-opacity",
          controlsHidden && "pointer-events-none opacity-0",
        )}
        title="Paylaştığın sekmeyi burada izliyorsun. Oynatmak ya da durdurmak için o sekmeye geç; sohbet orada mini pencerede görünür."
      >
        <span className="size-2 shrink-0 animate-pulse rounded-full bg-danger" />
        <span className="min-w-0 truncate text-xs text-white/85 tabular-nums">
          Yayındasın{!hasAudio && " · ses paylaşılmıyor"}
          {outgoing && <span className="text-white/55"> · {outgoing}</span>}
        </span>
        <Button size="sm" variant="danger-soft" onClick={onStop}>
          Durdur
        </Button>
      </div>
    </div>
  );
}
