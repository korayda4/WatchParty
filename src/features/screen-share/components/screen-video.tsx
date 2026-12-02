"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/core/lib/cn";
import { Button } from "@/core/ui/button";
import { Slider } from "@/core/ui/form-controls";
import { SpeakerHigh, SpeakerOff } from "@/core/ui/icons";
import { AudioSink } from "@/features/call/components/audio-sink";
import { mediaPrefs, useMediaPrefs } from "@/features/settings/media-prefs";

/** Film level while someone in the voice chat is talking (when "lower under speech" is on). */
const DUCK_GAIN = 0.3;

/** Friend's shared screen. Picture in a muted <video>; sound through AudioSink (speaker, volume, delay). */
export function ScreenVideo({
  stream,
  controlsHidden,
  talking,
}: {
  stream: MediaStream;
  controlsHidden?: boolean;
  /** Someone in the voice chat is talking right now. */
  talking?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const { screenVolume, audioDelayMs, duckWhileTalking } = useMediaPrefs();
  const duck = talking && duckWhileTalking ? DUCK_GAIN : 1;
  const [hasAudio, setHasAudio] = useState(() => stream.getAudioTracks().length > 0);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.srcObject = stream;
    void v.play().catch(() => {});
    const update = () => setHasAudio(stream.getAudioTracks().length > 0);
    stream.addEventListener("addtrack", update);
    stream.addEventListener("removetrack", update);
    return () => {
      stream.removeEventListener("addtrack", update);
      stream.removeEventListener("removetrack", update);
    };
  }, [stream]);

  return (
    <div className="relative size-full">
      <video ref={ref} autoPlay playsInline muted className="size-full bg-black object-contain" />
      <AudioSink stream={stream} volume={muted ? 0 : screenVolume * duck} delayMs={audioDelayMs} unlockLabel="Yayının sesini aç" />

      <div
        className={cn(
          "material absolute bottom-3 left-3 flex items-center gap-2 rounded-md p-1 pr-3 transition-opacity",
          controlsHidden && "pointer-events-none opacity-0",
        )}
      >
        {hasAudio ? (
          <>
            <Button
              variant="ghost"
              size="icon"
              className="text-white hover:bg-white/10"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? "Sesi aç" : "Sesi kapat"}
            >
              {muted || screenVolume === 0 ? <SpeakerOff /> : <SpeakerHigh />}
            </Button>
            <Slider
              value={muted ? 0 : screenVolume}
              onValueChange={(v) => {
                setMuted(false);
                mediaPrefs.set({ screenVolume: v });
              }}
              className="w-24"
              aria-label="Yayın ses düzeyi"
            />
          </>
        ) : (
          <span className="flex items-center gap-2 py-1.5 pl-2 text-xs text-white/80">
            <SpeakerOff className="size-4 text-warning" />
            Bu paylaşımda ses yok. Paylaşan kişi sekme sesini işaretlemeli.
          </span>
        )}
      </div>
    </div>
  );
}
