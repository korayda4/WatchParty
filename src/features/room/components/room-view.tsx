"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type RefObject } from "react";
import { useIsClient } from "@/core/hooks/use-is-client";
import { Button } from "@/core/ui/button";
import { Card } from "@/core/ui/card";
import { ArrowLeft, Spinner } from "@/core/ui/icons";
import { Lobby } from "@/features/call/components/lobby";
import { LocalMediaProvider } from "@/features/call/local-media-context";
import { TvPage, type TvHandle } from "@/features/tv/tv-stage";
import type { RoomRole, RoomStatus } from "../protocol";
import { RoomProvider, useRoomState } from "../room-context";
import { sessionStore } from "../session-store";
import { RoomShell } from "./room-shell";

const GUEST_WAIT: Partial<Record<RoomStatus, { title: string; text: string; final?: boolean }>> = {
  starting: { title: "Bağlanıyor", text: "Odaya ulaşılıyor." },
  authenticating: { title: "Odaya dönülüyor", text: "Kimliğin doğrulanıyor, onay gerekmeyecek." },
  "waiting-approval": { title: "Onay bekleniyor", text: "Oda sahibi isteğini görünce içeri alınacaksın." },
  "host-offline": { title: "Oda sahibi çevrimdışı", text: "Oda sahibinin sekmesi kapalı olabilir. Birkaç saniyede bir tekrar deneniyor." },
  rejected: { title: "İstek reddedildi", text: "Oda sahibi katılma isteğini kabul etmedi.", final: true },
  full: { title: "Oda dolu", text: "Bu odada şu an iki kişi var. Bir WatchParty odası iki kişiliktir.", final: true },
  replaced: { title: "Oda başka sekmede açık", text: "Bu odaya başka bir sekmeden girdin. Oradan devam edebilirsin.", final: true },
};

/** Top-left "Geri": the TV changes channel back to the home page. */
function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="ghost" size="sm" onClick={onClick} className="text-muted hover:text-fg">
      <ArrowLeft weight="bold" /> Geri
    </Button>
  );
}

/** Channel-change back to the home page. */
function useGoHome(tv: RefObject<TvHandle | null>) {
  const router = useRouter();
  return async () => {
    await tv.current?.switchOut();
    router.push("/");
  };
}

/**
 * Room entry flow, on the same TV as the home page:
 * lobby (name + mic) → [guest: waiting for approval] → the TV zooms to fill the window → room.
 * After the lobby has been completed once, a reload goes straight back in.
 */
export function RoomView({ roomId }: { roomId: string }) {
  const isClient = useIsClient();
  // Read once on the client; on the server this is null and the spinner renders.
  const [record] = useState(() => sessionStore.getRoom(roomId));
  const [joinedAs, setJoinedAs] = useState<string | null>(() => (record?.joined && record.name ? record.name : null));
  const [resumed] = useState(() => !!joinedAs);
  const [entering, setEntering] = useState(false);
  const tv = useRef<TvHandle>(null);
  const goHome = useGoHome(tv);

  if (!isClient)
    return (
      <TvPage>
        <Loading />
      </TvPage>
    );

  const role: RoomRole = record?.role === "host" ? "host" : "guest";

  const join = async (name: string) => {
    if (entering) return;
    setEntering(true);
    sessionStore.setName(name);
    sessionStore.updateRoom(roomId, { role, name, joined: true });
    // The host walks straight in: zoom now. A guest still waits for approval, still on the TV.
    if (role === "host") await tv.current?.zoomIn();
    setJoinedAs(name);
  };

  // Host after the zoom: the screen is black and fills the window until the room is ready.
  const fallback =
    role === "host" ? (
      <div className="h-dvh bg-[#050607]" />
    ) : (
      <TvPage>
        <Loading />
      </TvPage>
    );

  return (
    <LocalMediaProvider restore={resumed}>
      {joinedAs ? (
        <RoomProvider roomId={roomId} role={role} name={joinedAs} fallback={fallback}>
          <RoomGate roomId={roomId} myName={joinedAs} resumed={resumed} />
        </RoomProvider>
      ) : (
        <TvPage ref={tv} corner={<BackButton onClick={() => void goHome()} />}>
          <Lobby
            title={role === "host" ? "Odan hazır" : "Davet edildin"}
            description={
              role === "host"
                ? "Mikrofonunu ayarla. İçeri girince davet linkini arkadaşına gönderebilirsin."
                : "Mikrofonunu ayarla. Katıldığında oda sahibi seni onaylayacak."
            }
            cta={role === "host" ? "Odaya gir" : "Katılma isteği gönder"}
            initialName={record?.name || sessionStore.getName()}
            onJoin={(name) => void join(name)}
          />
        </TvPage>
      )}
    </LocalMediaProvider>
  );
}

function RoomGate({ roomId, myName, resumed }: { roomId: string; myName: string; resumed: boolean }) {
  const { status, role, error, everConnected } = useRoomState();
  // The host has already zoomed in from the lobby (or is coming back after a reload).
  const [entered, setEntered] = useState(role === "host" || everConnected);
  const tv = useRef<TvHandle>(null);
  const goHome = useGoHome(tv);
  const leave = () => {
    // Back out of the waiting screen: next time the lobby shows again.
    sessionStore.updateRoom(roomId, { joined: false });
    void goHome();
  };

  // Guest accepted: zoom the TV into the room.
  useEffect(() => {
    if (entered || status !== "connected") return;
    let alive = true;
    void (async () => {
      await tv.current?.zoomIn();
      if (alive) setEntered(true);
    })();
    return () => {
      alive = false;
    };
  }, [entered, status]);

  if (!entered) {
    const info =
      status === "error"
        ? { title: "Bağlantı kurulamadı", text: error ?? "Bilinmeyen hata.", final: true }
        : status === "connected"
          ? { title: "Odaya giriliyor", text: "Bağlantı kuruldu." }
          : (GUEST_WAIT[status] ?? GUEST_WAIT.starting!);
    return (
      <TvPage ref={tv} corner={<BackButton onClick={leave} />}>
        <Card tone="raised" padding="lg" className="flex w-full max-w-sm flex-col items-center gap-3 text-center">
          {!info.final && <Loading />}
          <h1 className="text-lg font-semibold">{info.title}</h1>
          <p className="text-[13px] text-muted">{info.text}</p>
          {info.final && (
            <Button className="mt-2" onClick={leave}>
              Ana sayfaya dön
            </Button>
          )}
        </Card>
      </TvPage>
    );
  }

  return <RoomShell roomId={roomId} myName={myName} resumed={resumed} />;
}

function Loading() {
  return <Spinner className="size-5 animate-spin text-muted" />;
}
