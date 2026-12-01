"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useIsClient } from "@/core/hooks/use-is-client";
import { buttonVariants } from "@/core/ui/button";
import { Card } from "@/core/ui/card";
import { Spinner } from "@/core/ui/icons";
import { Lobby } from "@/features/call/components/lobby";
import { LocalMediaProvider } from "@/features/call/local-media-context";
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
};

/**
 * Room entry flow: lobby (name + devices + permissions) → connect → room.
 * After the lobby has been completed once, a reload goes straight back in.
 */
export function RoomView({ roomId }: { roomId: string }) {
  const isClient = useIsClient();
  // Read once on the client; on the server this is null and the spinner renders.
  const [record] = useState(() => sessionStore.getRoom(roomId));
  const [joinedAs, setJoinedAs] = useState<string | null>(() => (record?.joined && record.name ? record.name : null));
  const [resumed] = useState(() => !!joinedAs);

  if (!isClient) return <FullCenter><Loading /></FullCenter>;

  const role: RoomRole = record?.role === "host" ? "host" : "guest";

  return (
    <LocalMediaProvider restore={resumed}>
      {joinedAs ? (
        <RoomProvider roomId={roomId} role={role} name={joinedAs} fallback={<FullCenter><Loading /></FullCenter>}>
          <RoomGate roomId={roomId} myName={joinedAs} resumed={resumed} />
        </RoomProvider>
      ) : (
        <Lobby
          title={role === "host" ? "Odan hazır" : "Davet edildin"}
          description={
            role === "host"
              ? "Kamera ve mikrofonunu ayarla. İçeri girince davet linkini arkadaşına gönderebilirsin."
              : "Kamera ve mikrofonunu ayarla. Katıldığında oda sahibi seni onaylayacak."
          }
          cta={role === "host" ? "Odaya gir" : "Katılma isteği gönder"}
          initialName={record?.name || sessionStore.getName()}
          onJoin={(name) => {
            sessionStore.setName(name);
            sessionStore.updateRoom(roomId, { role, name, joined: true });
            setJoinedAs(name);
          }}
        />
      )}
    </LocalMediaProvider>
  );
}

function RoomGate({ roomId, myName, resumed }: { roomId: string; myName: string; resumed: boolean }) {
  const { status, role, error, everConnected } = useRoomState();

  // Before the first connection a guest sees a waiting card; after that the room stays up and shows a banner.
  if (role === "guest" && status !== "connected" && !everConnected) {
    const info =
      status === "error"
        ? { title: "Bağlantı kurulamadı", text: error ?? "Bilinmeyen hata.", final: true }
        : (GUEST_WAIT[status] ?? GUEST_WAIT.starting!);
    return (
      <FullCenter>
        <Card tone="raised" padding="lg" className="flex w-full max-w-sm flex-col items-center gap-3 text-center">
          {!info.final && <Loading />}
          <h1 className="text-lg font-semibold">{info.title}</h1>
          <p className="text-[13px] text-muted">{info.text}</p>
          {info.final && (
            <Link href="/" className={buttonVariants({ className: "mt-2" })}>
              Ana sayfaya dön
            </Link>
          )}
        </Card>
      </FullCenter>
    );
  }

  return <RoomShell roomId={roomId} myName={myName} resumed={resumed} />;
}

function FullCenter({ children }: { children: ReactNode }) {
  return <div className="flex min-h-dvh items-center justify-center p-4">{children}</div>;
}

function Loading() {
  return <Spinner className="size-5 animate-spin text-muted" />;
}
