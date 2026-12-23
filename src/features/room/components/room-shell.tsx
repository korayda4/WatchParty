"use client";

import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useFullscreen } from "@/core/hooks/use-fullscreen";
import { useIdle } from "@/core/hooks/use-idle";
import { useLatest } from "@/core/hooks/use-latest";
import { useMediaQuery } from "@/core/hooks/use-media-query";
import { cn } from "@/core/lib/cn";
import { Button } from "@/core/ui/button";
import { Play, Question, SignOut, Spinner } from "@/core/ui/icons";
import { toast, Toaster } from "@/core/ui/toast";
import { availableSteps, Tour, type TourStep } from "@/core/ui/tour";
import { Wordmark } from "@/core/ui/wordmark";
import { AudioSink } from "@/features/call/components/audio-sink";
import { VoiceOverlay } from "@/features/call/components/voice-overlay";
import { VoicePanel, type VoiceParticipant } from "@/features/call/components/voice-presence";
import { useLocalMedia } from "@/features/call/local-media-context";
import { useAudioLevel } from "@/features/call/use-audio-level";
import { useTalking } from "@/features/call/use-talking";
import { useVoiceCall } from "@/features/call/use-voice-call";
import { LocalCameraProvider, useLocalCameraOwner } from "@/features/camera/camera-context";
import { CameraFloating } from "@/features/camera/components/camera-floating";
import { CameraSection, CameraSplitter, useCameraSidebarLayout } from "@/features/camera/components/camera-sidebar";
import { useCameraAdaptation, useCameraLink } from "@/features/camera/use-camera-link";
import { useCameraTiles } from "@/features/camera/use-camera-tiles";
import { ChatPanel } from "@/features/chat/components/chat-panel";
import type { ChatLinkActions } from "@/features/chat/components/message-links";
import { FloatingMessages } from "@/features/chat/components/floating-messages";
import { useChat } from "@/features/chat/use-chat";
import { ConnectionIndicator, StreamHealthChip } from "@/features/connection-health/components/connection-indicator";
import { HealthDialog } from "@/features/connection-health/components/health-dialog";
import { fmtCodec, fmtStream } from "@/features/connection-health/format";
import { useAutoFix } from "@/features/connection-health/use-auto-fix";
import { useConnectionHealth } from "@/features/connection-health/use-connection-health";
import { useStreamFixes } from "@/features/connection-health/use-stream-fixes";
import { useScreenShare } from "@/features/screen-share/use-screen-share";
import { GamesStage } from "@/features/games/components/games-stage";
import { getGameById } from "@/features/games/registry";
import { useGameRoom, type GameRoom } from "@/features/games/use-game-room";
import { SettingsDialog } from "@/features/settings/components/settings-dialog";
import { usePresence } from "@/features/metrics/use-presence";
import { useMediaPrefs } from "@/features/settings/media-prefs";
import { QueueDialog } from "@/features/watch/components/queue-dialog";
import { WatchStage } from "@/features/watch/components/watch-stage";
import { useLinkInfo } from "@/features/watch/link-info";
import { sourceInfo } from "@/features/watch/source";
import { useWatchQueue, type WatchQueue } from "@/features/watch/use-watch-queue";
import { useWatchRoom } from "@/features/watch/use-watch-room";
import { useLatency, useLatencyProbe, useMediaLink, useRoomBus, useRoomState } from "../room-context";
import { roomTour, roomTourSteps } from "../room-tour-steps";
import { sessionStore } from "../session-store";
import { useDocumentPip } from "../use-document-pip";
import { ControlBar, type ControlBarProps } from "./control-bar";
import { HelpDialog } from "./help-dialog";
import { InviteButton } from "./invite-button";
import { JoinRequestDialog } from "./join-request-dialog";
import { PipPanel } from "./pip-panel";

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
  const { status, role, remoteName, everConnected, pendingRequest } = useRoomState();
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
  const games = useGameRoom(bus, {
    connected,
    role,
    myName,
    onEnterGames: () => watch.pauseForSwitch(),
    onModeNotice: (nextMode, by) => {
      if (!by) return;
      toast.show(nextMode === "games" ? `${by} Oyunlar moduna geçti` : `${by} İzleme moduna döndü`);
    },
  });
  const inGames = games.mode === "games";
  const sharing = screen.localShare ? "me" : screen.remoteShare ? "friend" : null;
  const queue = useWatchQueue(bus, {
    roomId,
    connected,
    role,
    myName,
    open: (url) => {
      if (games.mode === "games") games.setMode("watch");
      return watch.open(url);
    },
  });
  // Room metrics (active rooms, how long they stay open): a heartbeat while this tab is in the room.
  const [clientId] = useState(() => sessionStore.clientId());
  usePresence({ roomId, clientId, name: myName, role });
  const [queueOpen, setQueueOpen] = useState(false);
  /** Something is on: a chat link can then also wait its turn instead of replacing it. */
  const live = !!watch.source || !!sharing;
  const addToQueue = (input: string, quiet = false) => {
    const result = queue.add(input);
    if (result === "full") toast.show("Sıra dolu, en fazla 100 link olabilir.", "warning");
    else if (result === "added" && !quiet) toast.show("Sıraya eklendi", "success");
    return result === "added";
  };
  const openLink = (input: string) => {
    const ok = watch.open(input);
    if (ok && games.mode === "games") games.setMode("watch");
    if (ok && sharing) toast.show("Link açıldı. Ekran paylaşımı bitince görünecek.");
    return ok;
  };
  const chatLinks: ChatLinkActions = {
    live,
    onOpen: (url) => void openLink(url),
    onQueue: (url) => void addToQueue(url),
  };
  // Off by default; back on only when this reload resumes the room it was on in.
  const camera = useLocalCameraOwner(resumed);
  const cam = useCameraLink({ media: link, bus, camera, connected, sharing });

  // ---- stream health: measure, explain, fix ----
  const health = useConnectionHealth({
    bus,
    connected,
    pingMs: latencyMs,
    sharing,
    getVoiceStats: voice.getStats,
    getScreenStats: screen.getStats,
    getCameraReport: cam.getReport,
  });
  // Cameras rank below the stream and the voice: each sample, the camera ladder gives way first…
  useCameraAdaptation(cam.adapt, health);
  const { applyFix, canRunHere } = useStreamFixes({ bus, sharing, adjustShare: screen.adjust });
  // …and screen-share fixes wait while a competing camera can still step down.
  useAutoFix({ health, enabled: prefs.autoFix, applyFix, cameraYield: cam.yieldFirst });
  const [healthOpen, setHealthOpen] = useState(false);

  // ---- layout modes ----
  const stageRef = useRef<HTMLDivElement>(null);
  const fs = useFullscreen(stageRef);
  const wide = useMediaQuery("(min-width: 1024px)", true);
  const smUp = useMediaQuery("(min-width: 640px)", true);
  const [theater, setTheater] = useState(false);
  const immersive = theater || fs.isFullscreen || !wide;
  const { idle, handlers: idleHandlers } = useIdle(2500);
  const hideChrome = fs.isFullscreen && idle;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [needsGesture, setNeedsGesture] = useState(() => resumed && !hasUserGesture());

  // ---- room tour: by itself on the first entry in this browser, again from the help dialog ----
  const [tourSteps, setTourSteps] = useState<TourStep[] | null>(null);
  const startTour = useCallback(() => setTourSteps(availableSteps(roomTourSteps(role))), [role]);
  const closeTour = useCallback(() => {
    roomTour.markSeen();
    setTourSteps(null);
  }, []);
  useEffect(() => {
    if (resumed || roomTour.seen()) return;
    // Once the black curtain of the entry transition has lifted (see .room-curtain).
    const timer = setTimeout(startTour, 900);
    return () => clearTimeout(timer);
  }, [resumed, startTour]);

  // ---- chat visibility + unread ----
  const [drawerOpen, setDrawerOpen] = useState(false);
  const chatVisible = !immersive || drawerOpen;
  const chatVisibleRef = useLatest(chatVisible);
  const [unread, setUnread] = useState(0);
  const chat = useChat(bus, myName, {
    onIncoming: () => {
      if (chatVisibleRef.current) return;
      setUnread((n) => n + 1);
    },
  });
  const incoming = chat.messages.filter((m) => !m.mine);
  const openChat = () => {
    setDrawerOpen(true);
    setUnread(0);
  };
  const toggleTheater = () => {
    setTheater((t) => !t);
    setUnread(0);
  };

  // ---- mini window over other tabs (Document Picture-in-Picture) ----
  const pip = useDocumentPip();
  const openPip = pip.open;
  // Chrome opens it by itself when you switch tabs while the mic is in use (e.g. to the tab you share).
  useEffect(() => {
    const session = navigator.mediaSession;
    if (!session || !pip.supported) return;
    const action = "enterpictureinpicture" as MediaSessionAction;
    try {
      session.setActionHandler(action, () => void openPip());
    } catch {
      return; // browser doesn't know the action
    }
    return () => {
      try {
        session.setActionHandler(action, null);
      } catch {
        /* ignore */
      }
    };
  }, [pip.supported, openPip]);

  const leave = () => {
    sessionStore.updateRoom(roomId, { joined: false });
    router.push("/");
  };

  // ---- voice participants ----
  const localLevel = useAudioLevel(localState.mic.on ? localState.micTrack : null);
  const remoteLevel = useAudioLevel(voice.remote?.getAudioTracks()[0]);
  // Each person's ping as they measure it (the friend reports theirs with the health samples).
  const me: VoiceParticipant = {
    name: myName,
    micOn: localState.mic.on,
    level: localLevel,
    pingMs: connected ? latencyMs : null,
    camera: cam.local.on,
  };
  const friend: VoiceParticipant | null = connected
    ? {
        name: friendName,
        micOn: voice.remoteMic,
        level: remoteLevel,
        note: voice.remote ? undefined : "Ses bağlanıyor",
        pingMs: health.remote?.pingMs ?? latencyMs,
        camera: cam.friend.on,
      }
    : null;

  // ---- cameras: a "Görüntü" section in the sidebar, floating tiles over the stage otherwise ----
  const camTiles = useCameraTiles({
    local: cam.local,
    friend: cam.friend,
    sendPaused: cam.sendPaused,
    myName,
    friendName,
    connected,
  });
  const asideRef = useRef<HTMLElement>(null);
  const voicePanelRef = useRef<HTMLDivElement>(null);
  const camLayout = useCameraSidebarLayout({ asideRef, voiceRef: voicePanelRef, shapes: camTiles.shapes, enabled: !immersive });
  const cameraSupported = typeof navigator.mediaDevices?.getUserMedia === "function";
  const cameraControl = cameraSupported
    ? {
        on: cam.local.on,
        onToggle: () => void cam.toggle(),
        disabled: cam.local.busy,
        label: cam.local.permission === "denied" && !cam.local.on ? "Kamera engellendi: izin vermek için tıkla" : undefined,
      }
    : undefined;
  // Only the friend's voice lowers the film: your own mic also hears the film and would keep it lowered.
  const talking = useTalking([voice.remoteMic ? remoteLevel : 0]);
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
    camera: cameraControl,
    screen: {
      on: !!screen.localShare,
      onToggle: () => (screen.localShare ? screen.stop() : void screen.start()),
      supported: screen.supported,
      disabled: !connected,
    },
    onSettings: () => setSettingsOpen(true),
    pip: pip.supported ? { on: !!pip.pipWindow, onToggle: () => (pip.pipWindow ? pip.close() : void pip.open()) } : undefined,
    playback:
      !inGames && watch.source && !sharing
        ? { canSync: watch.controllable, onSync: watch.pushSync, onCountdown: watch.startCountdown }
        : undefined,
    queue: !inGames ? { count: queue.items.length, onOpen: () => setQueueOpen(true) } : undefined,
    games: { on: inGames, onToggle: () => games.setMode(inGames ? "watch" : "games") },
    theater: wide && !fs.isFullscreen ? { on: theater, onToggle: toggleTheater } : undefined,
    fullscreen: { on: fs.isFullscreen, onToggle: () => void fs.toggle() },
    chat: immersive
      ? { on: drawerOpen, onToggle: () => (drawerOpen ? setDrawerOpen(false) : openChat()), unread }
      : undefined,
  };

  return (
    <div className="safe-area flex h-dvh flex-col overflow-hidden">
      {/* Opens from black: the end of the TV zoom from the lobby. */}
      <div aria-hidden className="room-curtain" />
      {/* Header */}
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line px-3 sm:px-4">
        <NextLink
          href="/"
          className="flex shrink-0 items-center"
          aria-label={inGames ? "Party Tonight, ana sayfa" : "WatchParty, ana sayfa"}
        >
          <Wordmark size="sm" mode={inGames ? "games" : "watch"} />
        </NextLink>
        <div className="flex shrink-0 items-center gap-1.5 ml-auto">
          <ConnectionIndicator health={health} onOpen={() => setHealthOpen(true)} />
          {role === "host" && <InviteButton data-tour="invite" roomId={roomId} className="hidden sm:inline-flex" />}
          <Button
            variant="secondary"
            size="icon"
            data-tour="help"
            onClick={() => setHelpOpen(true)}
            title="Nasıl kullanılır?"
            aria-label="Nasıl kullanılır?"
            className="[&_svg]:size-[18px]"
          >
            <Question weight="bold" />
          </Button>
          <Button variant="danger-soft" size="icon" onClick={leave} title="Odadan ayrıl" aria-label="Odadan ayrıl">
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
            data-tour="stage"
            {...idleHandlers}
            className={cn(
              "relative min-h-0 flex-1 overflow-hidden",
              inGames ? "bg-bg" : "bg-black",
              fs.isFullscreen ? "rounded-none" : "rounded-md ring-1 ring-line-soft",
              hideChrome && "cursor-none",
            )}
          >
            {inGames ? (
              <GamesStage
                games={games}
                bus={bus}
                role={role}
                connected={connected}
                myName={myName}
                friendName={friendName}
                latencyMs={latencyMs}
              />
            ) : (
              <WatchStage
                watch={watch}
                localShare={screen.localShare}
                remoteShare={screen.remoteShare}
                canShare={screen.supported}
                shareDisabled={!connected}
                onShare={() => void screen.start()}
                onStopShare={screen.stop}
                controlsHidden={hideChrome}
                outgoing={outgoing}
                talking={talking}
                onOpen={openLink}
                onQueue={(input) => addToQueue(input)}
                queueCount={queue.items.length}
                onPlayNext={queue.playNext}
                onShowQueue={() => setQueueOpen(true)}
                onEnded={(url) => {
                  // Only the video that is still on the stage moves the queue on (not a late event from the old one).
                  if (watch.isCurrent(url)) queue.playNext();
                }}
                floatingLink={!fs.isFullscreen}
              />
            )}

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
                {drawerOpen && (
                  <ChatPanel
                    variant="overlay"
                    messages={chat.messages}
                    onSend={chat.send}
                    disabled={!connected}
                    onClose={() => setDrawerOpen(false)}
                    links={chatLinks}
                    className="pointer-events-auto absolute inset-x-3 bottom-3 h-[55%] sm:inset-x-auto sm:top-3 sm:right-3 sm:h-auto sm:w-80"
                  />
                )}
              </div>
            )}

            {/* Discord-style "who's talking" in the corner of the picture, always there. */}
            {/* On a narrow fullscreen it steps below the controls while they show (like the cameras). */}
            <VoiceOverlay
              people={friend ? [friend, me] : [me]}
              className={cn(
                "pointer-events-none absolute left-3 z-5 transition-[top,bottom] duration-300 ease-out",
                inGames ? "bottom-3" : fs.isFullscreen && !smUp && !hideChrome ? "top-17" : "top-3",
              )}
            />
            {/* New messages from the friend float in for ten seconds each, over whatever is playing. */}
            <FloatingMessages messages={incoming} onOpen={openChat} className="absolute right-3 bottom-16 z-5" />
            {/*
              Cameras float top right, beside an open chat. Fullscreen: in the corner itself; on a narrow
              screen they step below the controls while those show. Otherwise under the link box / health chip.
            */}
            {immersive && (
              <CameraFloating
                tiles={camTiles.tiles}
                shapes={camTiles.shapes}
                onAspect={camTiles.onAspect}
                top={
                  fs.isFullscreen
                    ? `calc(${!smUp && !hideChrome ? "4.25rem" : "0.75rem"} + env(safe-area-inset-top))`
                    : "3.25rem"
                }
                right={`calc(${drawerOpen && smUp ? "21.5rem" : "0.75rem"} + ${fs.isFullscreen ? "env(safe-area-inset-right)" : "0px"})`}
                maxColumn={drawerOpen && !smUp ? 0.38 : 0.6}
                className="z-5"
              />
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
            <ControlBar
              variant="bar"
              info={<StageInfo watch={watch} screen={screen} queue={queue} games={games} friendName={friendName} />}
              {...controls}
            />
          )}
        </main>

        {/* Sidebar */}
        {!immersive && (
          <aside ref={asideRef} className="flex w-[340px] shrink-0 flex-col py-4 pr-4">
            {/* Ses */}
            <div ref={voicePanelRef} className="shrink-0">
              <VoicePanel me={me} friend={friend} emptySlot={emptySlot} />
            </div>
            {/* Görüntü: only while a camera is on; height follows the pictures, resizable against the chat. */}
            <CameraSection layout={camLayout} tiles={camTiles.tiles} onAspect={camTiles.onAspect} />
            {/* Mesaj: the rest. */}
            <div data-tour="chat" className="relative mt-3 flex min-h-28 flex-1 flex-col">
              <CameraSplitter layout={camLayout} className="absolute inset-x-0 -top-3 h-3" />
              <ChatPanel messages={chat.messages} onSend={chat.send} disabled={!connected} links={chatLinks} className="flex-1" />
            </div>
          </aside>
        )}
      </div>

      <AudioSink stream={voice.remote} volume={prefs.voiceVolume} unlockLabel={`${friendName} sesini aç`} />
      <JoinRequestDialog />
      {pip.pipWindow && (
        <PipPanel
          pipWindow={pip.pipWindow}
          people={friend ? [friend, me] : [me]}
          messages={chat.messages}
          onSend={chat.send}
          mic={controls.mic}
          camera={cameraControl}
          connected={connected}
        />
      )}
      <QueueDialog
        open={queueOpen}
        onClose={() => setQueueOpen(false)}
        queue={queue}
        current={watch.source}
        sharingNote={
          sharing === "friend" ? `${friendName} ekranını paylaşıyor` : sharing === "me" ? "Ekranını paylaşıyorsun" : undefined
        }
        myName={myName}
        onAdd={(input) => addToQueue(input, true)}
      />
      <HelpDialog
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        onStartTour={() => {
          setHelpOpen(false);
          startTour();
        }}
      />
      {/* A join request goes first: the tour steps aside until it is answered. */}
      {tourSteps && <Tour steps={tourSteps} onClose={closeTour} hidden={!!pendingRequest} doneLabel="Başlayalım" />}
      <HealthDialog
        open={healthOpen}
        onClose={() => setHealthOpen(false)}
        health={health}
        friendName={friendName}
        applyFix={(fix) => applyFix(fix)}
        canRunHere={canRunHere}
      />
      {/* The settings' camera tab reaches the room's camera through context (the lobby has none). */}
      <LocalCameraProvider value={camera}>
        <SettingsDialog
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          onOpenHealth={() => {
            setSettingsOpen(false);
            setHealthOpen(true);
          }}
        />
      </LocalCameraProvider>
      <Toaster />
    </div>
  );
}

/** Slim status strip under the header: invite hint, or reconnect notice after a drop. */
function RoomBanner({ roomId }: { roomId: string }) {
  const { status, role, everConnected, remoteName } = useRoomState();
  if (status === "connected") return null;

  if (status === "replaced") {
    return (
      <div className="flex shrink-0 items-center gap-2 border-b border-line bg-surface-2 px-4 py-2 text-[13px] text-muted">
        Bu odaya başka bir sekmeden girdin. Bu sekmeyi kapatabilirsin.
      </div>
    );
  }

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
        <InviteButton data-tour="invite" roomId={roomId} size="sm" variant="tinted" label="Kopyala" />
      </div>
    );
  }
  return null;
}

function StageInfo({
  watch,
  screen,
  queue,
  games,
  friendName,
}: {
  watch: ReturnType<typeof useWatchRoom>;
  screen: ReturnType<typeof useScreenShare>;
  queue: WatchQueue;
  games: GameRoom;
  friendName: string;
}) {
  const current = useLinkInfo(watch.source);
  const next = useLinkInfo(queue.items[0]?.url ?? null);
  let title = "Henüz bir şey açılmadı";
  let subtitle = "Link yapıştır, ekranını paylaş veya oyun aç";
  if (games.mode === "games") {
    const active = games.activeGame ? getGameById(games.activeGame) : null;
    title = active ? active.title : "Oyun Salonu";
    subtitle = active
      ? `${active.category === "coop-ai" ? "Takımlı AI'ya Karşı" : "1v1 Düello"} · ${active.tagline}`
      : "5 rekabetçi 1v1 ve 5 takımlı AI'ya karşı oyun";
  } else if (screen.remoteShare) {
    title = `${friendName} ekranını paylaşıyor`;
    subtitle = "Yayın durumu için üstteki sinyal simgesine tıkla";
  } else if (screen.localShare) {
    title = "Ekranını paylaşıyorsun";
    subtitle = "Kalite ve kodlayıcı ayarlardan değişir";
  } else if (watch.source && current) {
    title = current.title;
    subtitle = `${current.site} · ${sourceInfo[watch.source.kind].sync}`;
  }
  if (games.mode !== "games" && next) subtitle = `${subtitle} · Sıradaki: ${next.title}`;
  return (
    <div className="min-w-0">
      <p className="truncate text-[15px] font-semibold">{title}</p>
      <p className="truncate text-xs text-muted">{subtitle}</p>
    </div>
  );
}
