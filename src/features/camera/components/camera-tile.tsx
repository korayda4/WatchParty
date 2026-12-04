"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/core/lib/cn";
import { Avatar } from "@/core/ui/avatar";
import { WifiSlash } from "@/core/ui/icons";

export type CameraTileModel = {
  id: "me" | "friend";
  name: string;
  stream: MediaStream | null;
  /** Self-view: shown like a mirror. */
  mirrored: boolean;
  /** "paused": the network paused this camera. "connecting": no picture yet. */
  status: "live" | "connecting" | "paused";
  /** My own camera is live here but the network paused sending it to the friend. */
  sendPaused?: boolean;
};

/**
 * One camera picture. The <video> stays mounted while paused so the picture
 * comes back without a gap; the avatar covers it meanwhile.
 */
export function CameraTile({
  tile,
  compact = false,
  onAspect,
  className,
}: {
  tile: CameraTileModel;
  /** Small floating tile over the stage: shorter texts. */
  compact?: boolean;
  /** Reports the picture's real width / height whenever it changes. */
  onAspect?: (id: CameraTileModel["id"], aspect: number) => void;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const { stream, id } = tile;

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.srcObject = stream;
    if (stream) void v.play().catch(() => {});
    const report = () => {
      if (v.videoWidth && v.videoHeight) onAspect?.(id, v.videoWidth / v.videoHeight);
    };
    report();
    v.addEventListener("resize", report);
    v.addEventListener("loadedmetadata", report);
    return () => {
      v.removeEventListener("resize", report);
      v.removeEventListener("loadedmetadata", report);
    };
  }, [stream, id, onAspect]);

  const covered = tile.status !== "live" || !stream;
  const who = tile.id === "me" ? "Sen" : tile.name;

  return (
    <div className={cn("relative size-full overflow-hidden rounded-md bg-black", className)}>
      <video
        ref={ref}
        autoPlay
        playsInline
        muted
        aria-label={tile.id === "me" ? "Kameran" : `${tile.name} kamerası`}
        className={cn("size-full object-cover", tile.mirrored && "-scale-x-100", covered && "invisible")}
      />

      {covered && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface-2 px-2 text-center">
          <Avatar name={tile.name} size={compact ? "md" : "lg"} />
          {tile.status === "paused" ? (
            <span className="flex items-center gap-1.5 text-[11px] leading-tight text-muted">
              <WifiSlash weight="bold" className="size-3.5 shrink-0" />
              {compact ? "Bağlantı zayıf" : "Bağlantı zayıf, kamera duraklatıldı"}
            </span>
          ) : (
            !compact && <span className="text-[11px] text-subtle">Bağlanıyor</span>
          )}
        </div>
      )}

      {tile.sendPaused && (
        <span
          className="absolute top-1.5 left-1.5 flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] text-white/85 backdrop-blur-sm"
          title="Bağlantı zayıf: kameran şu an arkadaşına gönderilmiyor. Bağlantı düzelince kendiliğinden döner."
        >
          <WifiSlash weight="bold" className="size-3 shrink-0" />
          {!compact && "Gönderim duraklatıldı"}
        </span>
      )}

      <span className="pointer-events-none absolute bottom-1.5 left-1.5 max-w-[calc(100%-0.75rem)] truncate rounded-md bg-black/55 px-1.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-sm">
        {who}
      </span>
    </div>
  );
}
