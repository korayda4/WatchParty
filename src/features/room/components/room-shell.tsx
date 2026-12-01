"use client";

import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useFullscreen } from "@/core/hooks/use-fullscreen";
import { useIdle } from "@/core/hooks/use-idle";
import { useLatest } from "@/core/hooks/use-latest";
import { useMediaQuery } from "@/core/hooks/use-media-query";
import { cn } from "@/core/lib/cn";
import { Button } from "@/core/ui/button";
import { Play, SignOut, Spinner } from "@/core/ui/icons";
import { Toaster } from "@/core/ui/toast";
import { Wordmark } from "@/core/ui/wordmark";
import { AudioSink } from "@/features/call/components/audio-sink";
import { VoicePanel, VoicePip, type VoiceParticipant } from "@/features/call/components/voice-presence";
import { useLocalMedia } from "@/features/call/local-media-context";
import { useAudioLevel } from "@/features/call/use-audio-level";
import { useVoiceCall } from "@/features/call/use-voice-call";
import { ChatPanel } from "@/features/chat/components/chat-panel";
import { ChatToast } from "@/features/chat/components/chat-toast";
import { useChat, type ChatMessage } from "@/features/chat/use-chat";
import { ConnectionIndicator, StreamHealthChip } from "@/features/connection-health/components/connection-indicator";
import { HealthDialog } from "@/features/connection-health/components/health-dialog";
import { fmtCodec, fmtStream } from "@/features/connection-health/format";
import { useAutoFix } from "@/features/connection-health/use-auto-fix";
import { useConnectionHealth } from "@/features/connection-health/use-connection-health";
import { useStreamFixes } from "@/features/connection-health/use-stream-fixes";
import { useScreenShare } from "@/features/screen-share/use-screen-share";
import { SettingsDialog } from "@/features/settings/components/settings-dialog";
import { useMediaPrefs } from "@/features/settings/media-prefs";
import { LinkBar } from "@/features/watch/components/link-bar";
import { WatchStage } from "@/features/watch/components/watch-stage";
import { displayHost, sourceInfo } from "@/features/watch/source";
import { useWatchRoom } from "@/features/watch/use-watch-room";
import { useLatency, useLatencyProbe, useMediaLink, useRoomBus, useRoomState } from "../room-context";
import { sessionStore } from "../session-store";
import { ControlBar, type ControlBarProps } from "./control-bar";
import { InviteButton } from "./invite-button";
import { JoinRequestDialog } from "./join-request-dialog";
import { RoomStatusBadge } from "./room-status-badge";

/** Autoplay with sound needs a user gesture; a reloaded tab doesn't have one yet. */
const hasUserGesture = () =>
  (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive ?? true;

/**
 * Composition root of a room. Layout follows a video watch page:
 * header with link bar, player + controls on the left, voice + chat on the right.
 * Theater / fullscreen / narrow screens switch voice + chat to floating overlays.
 */
export function RoomShell({ roomId, myName, resumed }: { roomId: string; myName: string; resumed: boolean }) {
  const router = useRouter();
  const { status, role, remoteName, everConnected } = useRoomState();
  const bus = useRoomBus();
  const link = useMediaLink();
  const latencyProbe = useLatencyProbe();
  const latencyMs = useLatency();
  const { media: local, state: localState } = useLocalMedia();
  const prefs = useMediaPrefs();
  const connected = status === "connected";
  const friendName = remoteName ?? "Arkadaşın";

  // ---- features ----
  const voice = useVoiceCall({ media: link, bus, local, connected, role, mic: localState.mic.on });
  const screen = useScreenShare(link, bus, connected);
  const watch = useWatchRoom(bus, { roomId, connected, role, latency: latencyProbe });
  const sharing = screen.localShare ? "me" : screen.remoteShare ? "friend" : null;

  // ---- stream health: measure, explain, fix ----
  const health = useConnectionHealth({
    bus,
    connected,
    pingMs: latencyMs,
    sharing,
    getVoiceStats: voice.getStats,
    getScreenStats: screen.getStats,
  });
  const { applyFix, canRunHere } = useStreamFixes({ bus, sharing, adjustShare: screen.adjust });
  useAutoFix({ health, enabled: prefs.autoFix, applyFix });
  const [healthOpen, setHealthOpen] = useState(false);

  // ---- layout modes ----
  const stageRef = useRef<HTMLDivElement>(null);
  const fs = useFullscreen(stageRef);
  const wide = useMediaQuery("(min-width: 1024px)", true);
  const [theater, setTheater] = useState(false);
  const immersive = theater || fs.isFullscreen || !wide;
  const { idle, handlers: idleHandlers } = useIdle(2500);
  const hideChrome = fs.isFullscreen && idle;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [needsGesture, setNeedsGesture] = useState(() => resumed && !hasUserGesture());

  // ---- chat visibility + unread ----
  const [drawerOpen, setDrawerOpen] = useState(false);
  const chatVisible = !immersive || drawerOpen;
  const chatVisibleRef = useLatest(chatVisible);
  const [unread, setUnread] = useState(0);
  const [toast, setToast] = useState<ChatMessage | null>(null);
  const chat = useChat(bus, myName, {
    onIncoming: (m) => {
      if (chatVisibleRef.current) return;
      setUnread((n) => n + 1);
      setToast(m);
    },
  });
  const openChat = () => {
    setDrawerOpen(true);
    setUnread(0);
  };
  const toggleTheater = () => {
    setTheater((t) => !t);
    setUnread(0);
  };

  const leave = () => {
    sessionStore.updateRoom(roomId, { joined: false });
    router.push("/");
  };

  // ---- voice participants ----
  const localLevel = useAudioLevel(localState.mic.on ? localState.micTrack : null);
  const remoteLevel = useAudioLevel(voice.remote?.getAudioTracks()[0]);
  const me: VoiceParticipant = { name: myName, micOn: localState.mic.on, level: localLevel };
  const friend: VoiceParticipant | null = connected
    ? { name: friendName, micOn: voice.remoteMic, level: remoteLevel, note: voice.remote ? undefined : "Ses bağlanıyor" }
    : null;
  const emptySlot =
    role === "host" && !everConnected ? (
      <InviteButton roomId={roomId} size="sm" label="Davet linkini kopyala" />
    ) : (
      <span>{everConnected ? `${friendName} yeniden bağlanıyor` : "Bağlanıyor"}</span>
    );

  const outgoing =
    sharing === "me" && health.local.screen ? `${fmtStream(health.local.screen)}, ${fmtCodec(health.local.screen)}` : undefined;

  // ---- controls ----
  const controls: Omit<ControlBarProps, "variant"> = {
    mic: { on: localState.mic.on, onToggle: () => void local.setMic(!localState.mic.on), disabled: localState.mic.busy },
    screen: {
      on: !!screen.localShare,
      onToggle: () => (screen.localShare ? screen.stop() : void screen.start()),
      supported: screen.supported,
      disabled: !connected,
    },
    onSettings: () => setSettingsOpen(true),
    playback:
      watch.source && !sharing ? { canSync: watch.controllable, onSync: watch.pushSync, onCountdown: watch.startCountdown } : undefined,
    theater: wide && !fs.isFullscreen ? { on: theater, onToggle: toggleTheater } : undefined,
    fullscreen: { on: fs.isFullscreen, onToggle: () => void fs.toggle() },
    chat: immersive
      ? { on: drawerOpen, onToggle: () => (drawerOpen ? setDrawerOpen(false) : openChat()), unread }
      : undefined,
  };

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      {/* Header */}
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line px-3 sm:px-4">
        <NextLink href="/" className="flex shrink-0 items-center" aria-label="WatchParty, ana sayfa">
          <Wordmark size="sm" />
        </NextLink>
        <div className="mx-auto w-full max-w-xl min-w-0">
          <LinkBar onOpen={watch.open} />
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <ConnectionIndicator health={health} onOpen={() => setHealthOpen(true)} />
          <RoomStatusBadge className="hidden md:inline-flex" />
          {role === "host" && <InviteButton roomId={roomId} className="hidden sm:inline-flex" />}
          <Button variant="ghost" size="icon" onClick={leave} title="Odadan ayrıl" aria-label="Odadan ayrıl">
            <SignOut />
          </Button>
        </div>
      </header>

      <RoomBanner roomId={roomId} />

      <div className="flex min-h-0 flex-1">
        {/* Player column */}
        <main className="flex min-w-0 flex-1 flex-col gap-3 p-3 sm:p-4">
          <div
            ref={stageRef}
            {...idleHandlers}
            className={cn(
              "relative min-h-0 flex-1 overflow-hidden bg-black",
              fs.isFullscreen ? "rounded-none" : "rounded-md ring-1 ring-line-soft",
              hideChrome && "cursor-none",
            )}
          >
            <WatchStage
              watch={watch}
              localShare={screen.localShare}
              remoteShare={screen.remoteShare}
              remoteName={friendName}
              canShare={screen.supported && connected}
              onShare={() => void screen.start()}
              onStopShare={screen.stop}
              controlsHidden={hideChrome}
              outgoing={outgoing}
            />

            <div
              className={cn(
                "absolute left-1/2 -translate-x-1/2 transition-opacity duration-300",
                fs.isFullscreen ? "top-16" : "top-3",
                hideChrome && "pointer-events-none opacity-0",
              )}
            >
              <StreamHealthChip health={health} onOpen={() => setHealthOpen(true)} />
            </div>

            {immersive && (
              <div className={cn("pointer-events-none absolute inset-0 transition-opacity duration-300", hideChrome && "opacity-0")}>
                <div className={cn("pointer-events-auto absolute top-3 right-3", drawerOpen && "sm:right-[calc(20rem+1.5rem)]")}>
                  <VoicePip me={me} friend={friend} />
                </div>
                {drawerOpen && (
                  <ChatPanel
                    variant="overlay"
                    messages={chat.messages}
                    onSend={chat.send}
                    disabled={!connected}
                    onClose={() => setDrawerOpen(false)}
                    className="pointer-events-auto absolute inset-x-3 bottom-3 h-[55%] sm:inset-x-auto sm:top-3 sm:right-3 sm:h-auto sm:w-80"
                  />
                )}
                {!drawerOpen && (
                  <div className="pointer-events-auto absolute bottom-16 left-3">
                    <ChatToast message={toast} onOpen={openChat} />
                  </div>
                )}
              </div>
            )}

            {fs.isFullscreen && (
              <div
                className={cn(
                  "absolute inset-x-0 top-3 flex justify-center transition-opacity duration-300",
                  hideChrome && "pointer-events-none opacity-0",
                )}
              >
                <ControlBar
                  variant="overlay"
                  status={<ConnectionIndicator health={health} onOpen={() => setHealthOpen(true)} overlay />}
                  {...controls}
                />
              </div>
            )}

            {needsGesture && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/60 backdrop-blur-md">
                <Button
                  variant="primary"
                  size="lg"
                  onClick={() => {
                    setNeedsGesture(false);
                    watch.resume();
                  }}
                >
                  <Play weight="fill" /> Kaldığın yerden devam et
                </Button>
              </div>
            )}
          </div>

          {!fs.isFullscreen && (
            <ControlBar variant="bar" info={<StageInfo watch={watch} screen={screen} friendName={friendName} />} {...controls} />
          )}
        </main>

        {/* Sidebar */}
        {!immersive && (
          <aside className="flex w-[340px] shrink-0 flex-col gap-3 py-4 pr-4">
            <VoicePanel me={me} friend={friend} emptySlot={emptySlot} />
            <ChatPanel messages={chat.messages} onSend={chat.send} disabled={!connected} className="flex-1" />
          </aside>
        )}
      </div>

      <AudioSink stream={voice.remote} volume={prefs.voiceVolume} unlockLabel={`${friendName} sesini aç`} />
      <JoinRequestDialog />
      <HealthDialog
        open={healthOpen}
        onClose={() => setHealthOpen(false)}
        health={health}
        friendName={friendName}
        applyFix={(fix) => applyFix(fix)}
        canRunHere={canRunHere}
      />
      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onOpenHealth={() => {
          setSettingsOpen(false);
          setHealthOpen(true);
        }}
      />
      <Toaster />
    </div>
  );
}

/** Slim status strip under the header: invite hint, or reconnect notice after a drop. */
function RoomBanner({ roomId }: { roomId: string }) {
  const { status, role, everConnected, remoteName } = useRoomState();
  if (status === "connected") return null;

  if (everConnected) {
    const who =
      role === "host"
        ? `${remoteName ?? "Arkadaşın"} ayrıldı. Geri döndüğünde otomatik bağlanacak.`
        : "Oda sahibine yeniden bağlanılıyor…";
    return (
      <div className="flex shrink-0 items-center gap-2 border-b border-warning/20 bg-warning/8 px-4 py-2 text-[13px] text-warning">
        <Spinner className="size-3.5 animate-spin" /> {who}
      </div>
    );
  }

  if (role === "host" && status === "waiting-guest") {
    return (
      <div className="flex shrink-0 items-center gap-3 border-b border-accent/20 bg-accent/8 px-4 py-2 text-[13px]">
        <span className="min-w-0 flex-1 text-fg/90">
          Davet linkini arkadaşına gönder. Linke girdiğinde burada onay isteği çıkacak. Bu sekmeyi açık tut.
        </span>
        <InviteButton roomId={roomId} size="sm" variant="tinted" label="Kopyala" />
      </div>
    );
  }
  return null;
}

function StageInfo({
  watch,
  screen,
  friendName,
}: {
  watch: ReturnType<typeof useWatchRoom>;
  screen: ReturnType<typeof useScreenShare>;
  friendName: string;
}) {
  let title = "Henüz bir şey açılmadı";
  let subtitle = "Link yapıştır veya ekranını paylaş";
  if (screen.remoteShare) {
    title = `${friendName} ekranını paylaşıyor`;
    subtitle = "Yayın durumu için üstteki sinyal simgesine tıkla";
  } else if (screen.localShare) {
    title = "Ekranını paylaşıyorsun";
    subtitle = "Kalite ve kodlayıcı ayarlardan değişir";
  } else if (watch.source) {
    title = watch.source.kind === "youtube" ? "YouTube" : displayHost(watch.source.url);
    subtitle = sourceInfo[watch.source.kind].sync;
  }
  return (
    <div className="min-w-0">
      <p className="truncate text-[15px] font-semibold">{title}</p>
      <p className="truncate text-xs text-muted">{subtitle}</p>
    </div>
  );
}
