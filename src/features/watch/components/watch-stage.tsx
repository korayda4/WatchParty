"use client";

import { FilmSlate, ScreenShare, ShieldSlash, Spinner } from "@/core/ui/icons";
import { useEffect, useRef } from "react";
import { Button } from "@/core/ui/button";
import { ScreenVideo } from "@/features/screen-share/components/screen-video";
import { Html5Player } from "../players/html5-player";
import { IframePlayer } from "../players/iframe-player";
import { YouTubePlayer } from "../players/youtube-player";
import { displayHost } from "../source";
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
  remoteName,
  canShare,
  onShare,
  onStopShare,
  controlsHidden,
  outgoing,
}: {
  watch: Watch;
  localShare: MediaStream | null;
  remoteShare: MediaStream | null;
  remoteName: string;
  canShare: boolean;
  onShare: () => void;
  onStopShare: () => void;
  controlsHidden?: boolean;
  /** Live summary of what we're sending while sharing, e.g. "1920×1080, 60 fps, 14.2 Mbit/sn, H264 donanım". */
  outgoing?: string;
}) {
  const { source } = watch;
  const embed = useEmbedCheck(source?.kind === "iframe" ? source.url : null);

  let content: React.ReactNode;
  if (remoteShare) {
    content = <ScreenVideo stream={remoteShare} controlsHidden={controlsHidden} />;
  } else if (localShare) {
    content = <SharingNotice stream={localShare} onStop={onStopShare} outgoing={outgoing} />;
  } else if (!source) {
    content = <EmptyStage canShare={canShare} onShare={onShare} />;
  } else if (source.kind === "youtube") {
    content = <YouTubePlayer videoId={source.videoId} onReady={watch.onReady} onLocalChange={watch.onLocalChange} />;
  } else if (source.kind === "file") {
    content = <Html5Player url={source.url} hls={source.hls} onReady={watch.onReady} onLocalChange={watch.onLocalChange} />;
  } else if (embed === "blocked") {
    content = <BlockedEmbed host={displayHost(source.url)} canShare={canShare} onShare={onShare} />;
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
    <div className="relative size-full">
      {content}
      {remoteShare && (
        <div className="material pointer-events-none absolute top-3 left-3 rounded-md px-2.5 py-1 text-xs font-medium text-white">
          {remoteName} ekranını paylaşıyor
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

function EmptyStage({ canShare, onShare }: { canShare: boolean; onShare: () => void }) {
  return (
    <StageMessage icon={<FilmSlate />} title="Ne izliyoruz?">
      <p className="-mt-2 max-w-sm text-[13px] text-white/55">
        Üstteki kutuya bir link yapıştır. YouTube ve .mp4 / .m3u8 linkleri ikinizde senkron oynar. Diğer siteler için ekranını paylaş.
      </p>
      {canShare && (
        <Button variant="material" size="lg" onClick={onShare}>
          <ScreenShare /> Ekranı paylaş
        </Button>
      )}
    </StageMessage>
  );
}

function BlockedEmbed({ host, canShare, onShare }: { host: string; canShare: boolean; onShare: () => void }) {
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
      </ul>
      <Button variant="danger" onClick={onStop}>
        Paylaşımı durdur
      </Button>
    </StageMessage>
  );
}
