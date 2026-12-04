"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { cn } from "@/core/lib/cn";
import { Avatar } from "@/core/ui/avatar";
import { Button } from "@/core/ui/button";
import { Card } from "@/core/ui/card";
import { Mic, MicOff, Settings, ShieldWarning } from "@/core/ui/icons";
import { Input } from "@/core/ui/input";
import { Switch } from "@/core/ui/switch";
import { SettingsDialog } from "@/features/settings/components/settings-dialog";
import type { Permission } from "../local-media";
import { useLocalMedia } from "../local-media-context";
import { isSpeaking, useAudioLevel } from "../use-audio-level";
import { LevelMeter } from "./level-meter";

const PERMISSION_TEXT: Record<Permission, string> = {
  unknown: "Kontrol ediliyor",
  prompt: "İzin gerekiyor",
  granted: "İzin verildi",
  denied: "Tarayıcı engelledi",
  unavailable: "Mikrofon bulunamadı",
};

/**
 * Pre-join screen: name, microphone check and permission handling.
 * Joining without a mic is allowed (watch + chat only).
 */
export function Lobby({
  title,
  description,
  initialName,
  cta,
  onJoin,
}: {
  title: string;
  description: string;
  initialName: string;
  cta: string;
  onJoin: (name: string) => void;
}) {
  const { media, state } = useLocalMedia();
  const [name, setName] = useState(initialName);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const level = useAudioLevel(state.mic.on ? state.micTrack : null);
  const { mic } = state;
  const speaking = mic.on && isSpeaking(level);

  // Already allowed before? Bring the mic back to the last choice without another click.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || mic.permission !== "granted" || !state.stream) return;
    restored.current = true;
    void media.restore();
  }, [media, mic.permission, state.stream]);

  const needsPrompt = mic.permission === "prompt" || mic.permission === "unknown";
  let permissionTone = "text-muted";
  if (mic.permission === "granted") permissionTone = "text-success";
  else if (mic.permission === "denied") permissionTone = "text-danger";

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) onJoin(name.trim());
  };

  return (
    // No scroll box of its own: the TV screen scrolls (with safe centring) when this is taller than it.
    <div className="flex w-full justify-center">
      <div className="grid w-full max-w-3xl items-stretch gap-4 md:grid-cols-2 md:gap-10">
        {/* Mic check */}
        <Card padding="none" className="flex h-full flex-col items-center justify-center gap-4 p-4 text-center sm:gap-5 sm:p-6">
          <span className={cn("rounded-md p-1 ring-2 transition-[--tw-ring-color] duration-100", speaking ? "ring-success" : "ring-transparent")}>
            <Avatar name={name || "?"} size="lg" />
          </span>
          <div>
            <p className="text-[15px] font-semibold">{name || "Adın"}</p>
            <p className={cn("text-xs", permissionTone)}>{mic.busy ? "Bekleniyor…" : PERMISSION_TEXT[mic.permission]}</p>
          </div>
          <LevelMeter level={mic.on ? level : 0} className="w-full" />
          <div className="flex gap-2">
            <Button
              size="icon-lg"
              variant={mic.on ? "secondary" : "danger"}
              onClick={() => void media.setMic(!mic.on)}
              disabled={mic.busy || mic.permission === "unavailable"}
              title={mic.on ? "Mikrofonu kapat" : "Mikrofonu aç"}
              aria-label={mic.on ? "Mikrofonu kapat" : "Mikrofonu aç"}
            >
              {mic.on ? <Mic /> : <MicOff />}
            </Button>
            <Button size="icon-lg" onClick={() => setSettingsOpen(true)} title="Ses ayarları" aria-label="Ses ayarları">
              <Settings />
            </Button>
          </div>
        </Card>

        {/* Form */}
        <form onSubmit={submit} className="flex flex-col gap-4 sm:gap-5">
          <div>
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
            <p className="mt-1 text-muted">{description}</p>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium">Adın</span>
            <Input
              size="lg"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              placeholder="Arkadaşın seni böyle görecek"
              autoFocus={!initialName}
            />
          </label>

          <Card padding="none">
            <div className="flex items-center gap-3 px-3 py-2.5">
              <span className="flex size-8 items-center justify-center rounded-md bg-surface-2 text-muted [&_svg]:size-4">
                <Mic />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-medium">Mikrofon</div>
                <div className="text-xs text-muted">Sesli sohbet odaya girince kendiliğinden başlar.</div>
              </div>
              <Switch
                checked={mic.on}
                onCheckedChange={(on) => void media.setMic(on)}
                disabled={mic.busy || mic.permission === "unavailable"}
                aria-label={mic.on ? "Mikrofonu kapat" : "Mikrofonu aç"}
              />
            </div>
          </Card>

          {needsPrompt && (
            <Button variant="tinted" size="lg" onClick={() => void media.requestAccess()} disabled={mic.busy}>
              Mikrofona izin ver
            </Button>
          )}

          {mic.permission === "denied" && (
            <div className="flex gap-2.5 rounded-md border border-warning/25 bg-warning/10 p-3 text-[13px] text-warning">
              <ShieldWarning className="mt-0.5 size-4 shrink-0" />
              <p>
                İzin engellenmiş. Adres çubuğundaki site ayarları simgesine tıkla, mikrofonu <b>İzin ver</b> yap, sonra
                sayfayı yenile.
              </p>
            </div>
          )}

          <Button type="submit" variant="primary" size="lg" disabled={!name.trim()}>
            {cta}
          </Button>
          <p className="-mt-2 text-center text-xs text-subtle">Mikrofonsuz da katılabilirsin.</p>
        </form>
      </div>

      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
