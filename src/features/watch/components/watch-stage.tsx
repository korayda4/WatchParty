"use client";

import { ScreenShare, ShieldSlash, Spinner } from "@/core/ui/icons";
import { useEffect, useRef } from "react";
import { Button } from "@/core/ui/button";
import { LocalShareView } from "@/features/screen-share/components/local-share-view";
import { ScreenVideo } from "@/features/screen-share/components/screen-video";
import { Html5Player } from "../players/html5-player";
import { IframePlayer } from "../players/iframe-player";
import { YouTubePlayer } from "../players/youtube-player";
import { displayHost } from "../source";
import { LinkBar } from "./link-bar";
import { useEmbedCheck } from "../use-embed-check";
import type { useWatchRoom } from "../use-watch-room";

type Watch = ReturnType<typeof useWatchRoom>;

/**
 * What's on the big screen, in priority order:
 * friend's screen share → your own share → the opened link → empty state.
 */
export function WatchStage({
  watch,
  localShare,
  remoteShare,
  canShare,
  onShare,
  onStopShare,
  controlsHidden,
  outgoing,
  talking,
  onOpen,
  floatingLink,
  shareDisabled,
}: {
  watch: Watch;
  localShare: MediaStream | null;
  remoteShare: MediaStream | null;
  canShare: boolean;
  onShare: () => void;
  onStopShare: () => void;
  controlsHidden?: boolean;
  /** Live summary of what we're sending while sharing, e.g. "1920×1080, 60 fps, 14.2 Mbit/sn, H264 donanım". */
  outgoing?: string;
  /** Someone in the voice chat is talking (the shared film's sound is lowered under speech). */
  talking?: boolean;
  /** Open a pasted link; the same box sits in the empty stage and floats over a playing video. */
  onOpen: (input: string) => boolean;
  /** Reveal the link box over a playing video while the pointer is on the stage. */
  floatingLink?: boolean;
  /** Sharing needs the friend to be connected. */
  shareDisabled?: boolean;
}) {
  const { source } = watch;
  const embed = useEmbedCheck(source?.kind === "iframe" ? source.url : null);

  let content: React.ReactNode;
  if (remoteShare) {
    content = <ScreenVideo stream={remoteShare} controlsHidden={controlsHidden} talking={talking} />;
  } else if (localShare) {
    // A whole-screen share would show itself inside itself, so that one keeps the small preview.
    const wholeScreen = localShare.getVideoTracks()[0]?.getSettings().displaySurface === "monitor";
    content = wholeScreen ? (
      <SharingNotice stream={localShare} onStop={onStopShare} outgoing={outgoing} />
    ) : (
      <LocalShareView stream={localShare} onStop={onStopShare} outgoing={outgoing} controlsHidden={controlsHidden} />
    );
  } else if (!source) {
    content = <EmptyStage canShare={canShare} shareDisabled={shareDisabled} onShare={onShare} onOpen={onOpen} />;
  } else if (source.kind === "youtube") {
    content = <YouTubePlayer videoId={source.videoId} onReady={watch.onReady} onLocalChange={watch.onLocalChange} />;
  } else if (source.kind === "file") {
    content = <Html5Player url={source.url} hls={source.hls} onReady={watch.onReady} onLocalChange={watch.onLocalChange} />;
  } else if (embed === "blocked") {
    content = (
      <BlockedEmbed host={displayHost(source.url)} canShare={canShare} onShare={onShare} friendOpened={watch.openedBy === "friend"} />
    );
  } else {
    content = (
      <>
        <IframePlayer url={source.url} onReady={watch.onReady} />
        {embed === "checking" && (
          <div className="material absolute top-3 left-3 flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-white/80">
            <Spinner className="size-3.5 animate-spin" /> Site kontrol ediliyor
          </div>
        )}
      </>
    );
  }

  return (
    <div className="group/stage relative size-full">
      {content}
      {source && !remoteShare && !localShare && floatingLink && (
        <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center px-4">
          <div className="pointer-events-none w-full max-w-md opacity-0 transition-opacity duration-200 focus-within:pointer-events-auto focus-within:opacity-100 group-hover/stage:pointer-events-auto group-hover/stage:opacity-100">
            <LinkBar onOpen={onOpen} className="h-9 shadow-float" />
          </div>
        </div>
      )}
      {watch.countdown !== null && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/55">
          <span key={watch.countdown} className="text-[120px] leading-none font-semibold tracking-tight text-white tabular-nums">
            {watch.countdown > 0 ? watch.countdown : "Başlat"}
          </span>
        </div>
      )}
    </div>
  );
}

function StageMessage({ icon, title, children }: { icon: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex size-full flex-col items-center justify-center gap-4 p-6 text-center">
      <span className="flex size-12 items-center justify-center rounded-md bg-white/6 text-white/70 [&_svg]:size-6">{icon}</span>
      <div className="max-w-md">
        <h2 className="text-lg font-semibold text-white">{title}</h2>
      </div>
      {children}
    </div>
  );
}

function EmptyStage({
  canShare,
  shareDisabled,
  onShare,
  onOpen,
}: {
  canShare: boolean;
  shareDisabled?: boolean;
  onShare: () => void;
  onOpen: (input: string) => boolean;
}) {
  return (
    <div className="flex size-full flex-col items-center gap-4 overflow-y-auto px-6 pt-[12%] pb-6 text-center">
      <div className="w-full max-w-lg">
        <h2 className="mb-1.5 text-lg font-semibold text-white">Ne izliyoruz?</h2>
        <p className="mb-4 text-[13px] text-white/50">YouTube ve .mp4 / .m3u8 linkleri ikinizde senkron oynar.</p>
        <LinkBar onOpen={onOpen} className="h-11" />
      </div>
      {canShare && (
        <>
          <div className="flex w-full max-w-lg items-center gap-3 text-xs text-white/35">
            <span className="h-px flex-1 bg-white/8" />
            veya
            <span className="h-px flex-1 bg-white/8" />
          </div>
          <Button variant="material" size="lg" onClick={onShare} disabled={shareDisabled}>
            <ScreenShare /> Ekranı paylaş
          </Button>
          <p className="max-w-sm text-xs text-white/40">
            {shareDisabled
              ? "Arkadaşın bağlanınca ekranını paylaşabilirsin."
              : "Diğer siteler için sekmeni paylaş; sekme sesini de işaretlemeyi unutma."}
          </p>
        </>
      )}
    </div>
  );
}

function BlockedEmbed({
  host,
  canShare,
  onShare,
  friendOpened,
}: {
  host: string;
  canShare: boolean;
  onShare: () => void;
  /** The friend opened this link: they share it, this side only waits (nothing to paste or open). */
  friendOpened: boolean;
}) {
  if (friendOpened) {
    return (
      <StageMessage icon={<ShieldSlash />} title={`${host} gömülmeye izin vermiyor`}>
        <p className="-mt-2 max-w-sm text-[13px] text-white/55">
          Linki arkadaşın açtı. O sekmesini paylaşınca yayın burada kendiliğinden başlar, senin bir şey yapmana gerek yok.
        </p>
      </StageMessage>
    );
  }
  return (
    <StageMessage icon={<ShieldSlash />} title={`${host} gömülmeye izin vermiyor`}>
      <p className="-mt-2 max-w-sm text-[13px] text-white/55">
        Siteyi yeni sekmede aç, sonra o sekmeyi paylaş. Paylaşım penceresinde <b className="text-white/80">sekme sesini de paylaş</b> seçeneğini işaretle.
      </p>
      {canShare && (
        <Button variant="primary" size="lg" onClick={onShare}>
          <ScreenShare /> Sekmeyi paylaş
        </Button>
      )}
    </StageMessage>
  );
}

function SharingNotice({ stream, onStop, outgoing }: { stream: MediaStream; onStop: () => void; outgoing?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  const hasAudio = stream.getAudioTracks().length > 0;

  return (
    <StageMessage icon={<ScreenShare />} title="Ekranını paylaşıyorsun">
      <video ref={ref} autoPlay playsInline muted className="aspect-video w-72 rounded-md border border-white/10 bg-black object-contain" />
      {outgoing && <p className="text-xs text-white/70 tabular-nums">{outgoing}</p>}
      <ul className="max-w-sm space-y-1 text-left text-[13px] text-white/55">
        <li>
          {hasAudio
            ? "Görüntü ve ses arkadaşına gidiyor."
            : "Ses paylaşılmıyor. Sesi de göndermek için paylaşımı durdur, sekme sesini işaretleyerek yeniden başlat."}
        </li>
        <li>En net görüntü için paylaştığın sekmede videoyu tam ekran yap.</li>
        <li>O sekmeye geçince sesli sohbet ve mesajlar küçük bir pencerede üstte kalır (alttaki mini pencere düğmesiyle de açılır).</li>
      </ul>
      <Button variant="danger" onClick={onStop}>
        Paylaşımı durdur
      </Button>
    </StageMessage>
  );
}
