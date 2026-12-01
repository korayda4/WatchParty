"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/core/ui/button";
import { Chat, Mic, Popcorn, ScreenShare, ShieldCheck } from "@/core/ui/icons";
import { Wordmark } from "@/core/ui/wordmark";
import { sessionStore } from "@/features/room/session-store";

const FEATURES = [
  { icon: Popcorn, title: "Aynı anda oynar", text: "YouTube ve video linklerinde biri durdurunca ikinizde durur." },
  { icon: ScreenShare, title: "Her site, tam kalite", text: "Sekmeni 60 fps ve stereo sesle paylaş, sınır yok." },
  { icon: Mic, title: "Sesli sohbet", text: "Odaya girince kendiliğinden başlar, ekstra tık yok." },
  { icon: Chat, title: "Sohbet", text: "Tam ekranda bile mesajlar köşede belirir." },
  { icon: ShieldCheck, title: "Sadece davetli", text: "Linke giren herkes senin onayını bekler." },
];

export default function HomePage() {
  const router = useRouter();

  const createRoom = () => {
    const id = crypto.randomUUID();
    sessionStore.createHostRoom(id);
    router.push(`/room/${id}`);
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-14 items-center border-b border-line px-4">
        <Wordmark size="sm" />
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-12 px-4 py-12 sm:px-6">
        <section className="flex max-w-2xl flex-col items-start gap-5">
          <h1 className="pt-2">
            <Wordmark size="lg" />
          </h1>
          <p className="text-2xl leading-[1.1] font-semibold tracking-tight sm:text-4xl">
            Ayrı evlerde,
            <br />
            aynı koltukta.
          </p>
          <p className="max-w-[52ch] text-[15px] text-muted sm:text-base">
            Bir oda aç, linki arkadaşına gönder. Aynı videoyu aynı saniyede izleyin, konuşun, yazışın.
          </p>
          <Button variant="primary" size="lg" onClick={createRoom} className="px-6">
            Oda oluştur
          </Button>
        </section>

        <ul className="grid gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-2 lg:grid-cols-5">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex flex-col gap-2 bg-surface p-4">
              <Icon className="size-5 text-accent" />
              <span className="text-[13px] font-semibold">{title}</span>
              <span className="text-[13px] leading-snug text-muted">{text}</span>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
