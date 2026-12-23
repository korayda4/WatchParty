"use client";

import { createContext, useContext, type ReactNode } from "react";
import { cn } from "@/core/lib/cn";
import { Button, type ButtonProps } from "@/core/ui/button";
import {
  Chat,
  ExitFullscreen,
  Fullscreen,
  GameController,
  Mic,
  MicOff,
  PictureInPicture,
  Queue,
  Resync,
  ScreenShare,
  Settings,
  Television,
  Theater,
  Timer,
  VideoCamera,
  VideoCameraSlash,
} from "@/core/ui/icons";

type Toggle = { on: boolean; onToggle: () => void; disabled?: boolean };

export type ControlBarProps = {
  variant: "bar" | "overlay";
  info?: ReactNode;
  /** Leading slot, e.g. the connection indicator in fullscreen. */
  status?: ReactNode;
  mic: Toggle;
  /** Off by default and quiet when off (no red: a camera being off is normal). */
  camera?: Toggle & { label?: string };
  screen: Toggle & { supported: boolean };
  onSettings: () => void;
  /** Always-on-top mini window (voice + chat) for watching in another tab. */
  pip?: Toggle;
  playback?: { canSync: boolean; onSync: () => void; onCountdown: () => void };
  /** Opens the shared "up next" list; `count` links are waiting. */
  queue?: { count: number; onOpen: () => void };
  /** Toggle between Watch mode and Games mode (also works in fullscreen). */
  games?: Toggle;
  theater?: Toggle;
  fullscreen: Toggle;
  chat?: Toggle & { unread: number };
};

const OverlayContext = createContext(false);

/** One row of controls; `bar` sits under the player, `overlay` floats over it in fullscreen. */
export function ControlBar({
  variant,
  info,
  status,
  mic,
  camera,
  screen,
  onSettings,
  pip,
  playback,
  queue,
  games,
  theater,
  fullscreen,
  chat,
}: ControlBarProps) {
  const overlay = variant === "overlay";

  return (
    <OverlayContext.Provider value={overlay}>
      <div
        className={cn(
          "flex items-center gap-3",
          overlay ? "material rounded-md p-1.5 shadow-float" : "min-h-10 flex-wrap justify-between",
        )}
      >
        {info && <div className="min-w-0 flex-1">{info}</div>}

        <div className="flex flex-wrap items-center gap-1.5">
          {status && <Group>{status}</Group>}
          <Group>
            <div data-tour="media" className="flex items-center gap-1.5">
              <Control label={mic.on ? "Mikrofonu kapat" : "Mikrofonu aç"} danger={!mic.on} onClick={mic.onToggle} disabled={mic.disabled}>
                {mic.on ? <Mic /> : <MicOff />}
              </Control>
              {camera && (
                <Control
                  label={camera.label ?? (camera.on ? "Kamerayı kapat" : "Kamerayı aç")}
                  active={camera.on}
                  onClick={camera.onToggle}
                  disabled={camera.disabled}
                >
                  {camera.on ? <VideoCamera weight="fill" /> : <VideoCameraSlash />}
                </Control>
              )}
            </div>
            {screen.supported && (
              <Control
                data-tour="screen"
                label={screen.on ? "Paylaşımı durdur" : "Ekranı paylaş"}
                active={screen.on}
                onClick={screen.onToggle}
                disabled={screen.disabled}
              >
                <ScreenShare weight={screen.on ? "fill" : "regular"} />
              </Control>
            )}
            <Control data-tour="settings" label="Ayarlar" onClick={onSettings}>
              <Settings />
            </Control>
            {pip && (
              <Control
                data-tour="pip"
                label={pip.on ? "Mini pencereyi kapat" : "Mini pencere"}
                active={pip.on}
                onClick={pip.onToggle}
                disabled={pip.disabled}
              >
                <PictureInPicture />
              </Control>
            )}
          </Group>

          {(queue || playback) && (
            <Group tour="queue">
              {queue && (
                <span className="relative">
                  <Control label={queue.count ? `Sıra (${queue.count} video)` : "Sıra"} onClick={queue.onOpen}>
                    <Queue />
                  </Control>
                  {queue.count > 0 && (
                    <span className="pointer-events-none absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-sm bg-fg px-1 text-[10px] font-semibold text-bg tabular-nums">
                      {queue.count > 9 ? "9+" : queue.count}
                    </span>
                  )}
                </span>
              )}
              {playback?.canSync && (
                <Control label="Arkadaşını senin konumuna getir" onClick={playback.onSync}>
                  <Resync />
                </Control>
              )}
              {playback && (
                <Control label="İkinizde 3-2-1 say" onClick={playback.onCountdown}>
                  <Timer />
                </Control>
              )}
            </Group>
          )}

          <Group>
            {games && (
              <Button
                data-tour="mode-switch"
                size="md"
                variant={overlay ? "material" : "secondary"}
                pressed={!overlay && games.on}
                onClick={games.onToggle}
                title={games.on ? "İzleme moduna geç" : "Oyunlar moduna geç"}
                aria-label={games.on ? "İzle" : "Oyna"}
                disabled={games.disabled}
              >
                {games.on ? (
                  <>
                    <Television weight="fill" />
                    <span>İzle</span>
                  </>
                ) : (
                  <>
                    <GameController weight="fill" />
                    <span>Oyna</span>
                  </>
                )}
              </Button>
            )}
            {chat && (
              <span className="relative">
                <Control
                  data-tour="chat"
                  label={chat.on ? "Sohbeti gizle" : "Sohbeti göster"}
                  active={chat.on}
                  onClick={chat.onToggle}
                >
                  <Chat weight={chat.on ? "fill" : "regular"} />
                </Control>
                {chat.unread > 0 && !chat.on && (
                  <span className="pointer-events-none absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-sm bg-danger px-1 text-[10px] font-semibold text-white tabular-nums">
                    {chat.unread > 9 ? "9+" : chat.unread}
                  </span>
                )}
              </span>
            )}
            {theater && (
              <Control label={theater.on ? "Varsayılan görünüm" : "Tiyatro modu"} active={theater.on} onClick={theater.onToggle}>
                <Theater weight={theater.on ? "fill" : "regular"} />
              </Control>
            )}
            <Control label={fullscreen.on ? "Tam ekrandan çık" : "Tam ekran"} onClick={fullscreen.onToggle}>
              {fullscreen.on ? <ExitFullscreen /> : <Fullscreen />}
            </Control>
          </Group>
        </div>
      </div>
    </OverlayContext.Provider>
  );
}

function Control({ label, danger, active, children, ...props }: ButtonProps & { label: string; danger?: boolean; active?: boolean }) {
  const overlay = useContext(OverlayContext);
  let variant: ButtonProps["variant"] = overlay ? "material" : "secondary";
  if (danger) variant = "danger-tinted";
  return (
    <Button size="icon" variant={variant} pressed={!overlay && !!active} title={label} aria-label={label} {...props}>
      {children}
    </Button>
  );
}

/** `tour`: the room tour can light up this group (see core/ui/tour). */
function Group({ children, tour }: { children: ReactNode; tour?: string }) {
  return (
    <div data-tour={tour} className="flex items-center gap-1.5 [&+&]:border-l [&+&]:border-line-soft [&+&]:pl-1.5">
      {children}
    </div>
  );
}
