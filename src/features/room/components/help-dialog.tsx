"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/core/lib/cn";
import { Accordion } from "@/core/ui/accordion";
import { Button } from "@/core/ui/button";
import { Dialog } from "@/core/ui/dialog";
import { Check, DragHandle, Headphones, Link, Mic, Play, Question, QueueAdd, Settings, VideoCamera } from "@/core/ui/icons";

/** Miniature app window used as a simple "screenshot". */
function Shot({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-md bg-bg ring-1 ring-white/6", className)}>
      <div className="flex h-5 items-center gap-1 bg-white/3 px-2">
        <span className="size-1.5 rounded-full bg-white/15" />
        <span className="size-1.5 rounded-full bg-white/15" />
        <span className="size-1.5 rounded-full bg-white/15" />
      </div>
      <div className="p-3">{children}</div>
    </div>
  );
}

const Pill = ({ children, strong }: { children: ReactNode; strong?: boolean }) => (
  <span className={cn("inline-flex h-6 items-center gap-1.5 rounded-md px-2 text-[11px]", strong ? "bg-fg text-bg" : "bg-white/6 text-muted")}>
    {children}
  </span>
);

function Step({
  title,
  text,
  shot,
  open,
  onOpenChange,
}: {
  title: string;
  text: string;
  shot: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Accordion title={title} headerClassName="py-1" open={open} onOpenChange={onOpenChange}>
      <div className="flex flex-col gap-3 px-3.5 pb-4">
        <p className="text-[13px] leading-relaxed text-muted">{text}</p>
        {shot}
      </div>
    </Accordion>
  );
}

export function HelpDialog({ open, onClose, onStartTour }: { open: boolean; onClose: () => void; onStartTour?: () => void }) {
  // One section at a time: opening another closes the current one.
  const [current, setCurrent] = useState<string | null>(null);
  const bind = (id: string) => ({ open: current === id, onOpenChange: (o: boolean) => setCurrent(o ? id : null) });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Nasıl kullanılır?"
      description="Her özellik kısaca, küçük örneklerle."
      icon={Question}
      tint={["#64d2ff", "#bf5af2"]}
      className="sm:max-w-lg"
    >
      <div className="min-h-0 flex-1 divide-y divide-line overflow-y-auto border-t border-line">
        {onStartTour && (
          <div className="flex items-center gap-3 px-3.5 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium text-fg">Odayı tanıt</p>
              <p className="text-xs text-muted">Video, yayın ve sohbet düğmelerinin yerini adım adım gösterir.</p>
            </div>
            <Button variant="primary" size="sm" onClick={onStartTour}>
              <Play weight="fill" /> Başlat
            </Button>
          </div>
        )}
        <Step
          {...bind("link")}
          title="Link yapıştırıp birlikte izle"
          text="Ekranın ortasındaki kutuya bir YouTube ya da .mp4 / .m3u8 linki yapıştır ve Aç'a bas. Oynat, durdur ve ileri sarma ikinizde aynı anda olur."
          shot={
            <Shot>
              <div className="flex gap-1.5">
                <div className="flex h-7 flex-1 items-center gap-2 rounded-md bg-white/6 px-2 text-[11px] text-muted">
                  <Link className="size-3.5" /> youtube.com/watch?v=…
                </div>
                <Pill strong>Aç</Pill>
              </div>
              <div className="mt-2.5 flex h-20 items-center justify-center rounded-md bg-black text-white/40">
                <Play weight="fill" className="size-6" />
              </div>
            </Shot>
          }
        />
        <Step
          {...bind("queue")}
          title="Sıraya ekle"
          text="Sohbete atılan linklerin altında Aç ve Sıraya ekle çıkar; link kutusunda da Sıraya ekle var. Alttaki sıra düğmesiyle listeyi görüp sürükleyerek sıralayabilirsiniz. YouTube ya da video dosyası bitince sıradaki kendiliğinden başlar."
          shot={
            <Shot>
              <div className="flex items-center gap-1.5">
                <span className="rounded-md bg-white/6 px-2 py-1 text-[11px] text-muted">youtube.com/watch?v=…</span>
              </div>
              <div className="mt-1.5 flex gap-1.5">
                <Pill>
                  <Play weight="fill" className="size-3" /> Aç
                </Pill>
                <Pill strong>
                  <QueueAdd className="size-3" /> Sıraya ekle
                </Pill>
              </div>
              <div className="mt-2.5 space-y-1">
                {["1  Sıradaki video", "2  Ondan sonraki"].map((t) => (
                  <div key={t} className="flex items-center gap-2 rounded-md bg-white/6 px-2 py-1.5 text-[11px] text-fg">
                    <DragHandle weight="bold" className="size-3.5 text-muted" />
                    {t}
                  </div>
                ))}
              </div>
            </Shot>
          }
        />
        <Step
          {...bind("share")}
          title="Ekran paylaşarak izle"
          text="Netflix gibi gömülemeyen siteler için “Ekranı paylaş”a bas, Sekme'yi seç ve altındaki “Sekme sesini de paylaş” kutusunu işaretle. Yoksa arkadaşın sesi duymaz."
          shot={
            <Shot>
              <div className="flex gap-1.5">
                <Pill>Tüm ekran</Pill>
                <Pill strong>Sekme</Pill>
                <Pill>Pencere</Pill>
              </div>
              <div className="mt-2.5 flex items-center gap-2 rounded-md bg-white/6 px-2.5 py-2 text-[11px] text-fg">
                <span className="flex size-4 items-center justify-center rounded-sm bg-fg text-bg">
                  <Check weight="bold" className="size-3" />
                </span>
                Sekme sesini de paylaş
              </div>
            </Shot>
          }
        />
        <Step
          {...bind("invite")}
          title="Arkadaşını davet et"
          text="Sağ üstteki “Davet linki”ne bas, kopyalanan linki arkadaşına gönder. Girince önünde onay isteği çıkar, kabul edince odaya katılır. Bu sekmeyi açık tut."
          shot={
            <Shot>
              <div className="flex items-center justify-end gap-1.5">
                <Pill strong>
                  <Link className="size-3" /> Davet linki
                </Pill>
              </div>
              <div className="mt-2.5 flex items-center gap-2 rounded-md bg-white/6 px-2.5 py-2 text-[11px] text-fg">
                <span className="flex size-5 items-center justify-center rounded-md bg-[#ffd60a] text-[10px] font-semibold text-black">A</span>
                Ali katılmak istiyor
                <span className="ml-auto text-muted">Kabul et</span>
              </div>
            </Shot>
          }
        />
        <Step
          {...bind("camera")}
          title="Kamerayı aç"
          text="Alttaki kamera düğmesiyle kameranı aç. Görüntüler sesli sohbetin altında çıkar, aradaki çizgiyi sürükleyerek büyütebilirsin. İnternet zorlanırsa önce kamera kısılır, gerekirse durur: film ve ses hep önce gelir."
          shot={
            <Shot>
              <div className="flex items-center gap-2 rounded-md bg-white/6 px-2.5 py-2 text-[11px] text-fg">
                <Mic className="size-4 text-muted" /> Sesli sohbet
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                <div className="flex aspect-video items-center justify-center rounded-md bg-black text-white/40">
                  <VideoCamera className="size-5" />
                </div>
                <div className="flex aspect-video items-center justify-center rounded-md bg-black text-white/40">
                  <VideoCamera className="size-5" />
                </div>
              </div>
              <div className="mx-auto mt-1.5 h-1 w-8 rounded-full bg-white/15" />
            </Shot>
          }
        />
        <Step
          {...bind("echo")}
          title="Kulaklık takmalı mıyım?"
          text="Kulaklık önerilir: kulaklıksız konuşurken hoparlörden çıkan film ve arkadaşının sesi mikrofona girip yankı yapabilir. Arkadaşın konuşurken film sesi kendiliğinden kısılır; bunu Ayarlar > Ses bölümünden kapatabilirsin."
          shot={
            <Shot>
              <div className="flex items-center gap-2 text-[11px] text-fg">
                <Headphones className="size-4 text-muted" />
                Kulaklıkla en temiz ses
              </div>
              <div className="mt-2 flex items-center gap-2 text-[11px] text-fg">
                <Settings className="size-4 text-muted" />
                Konuşurken yayını kıs
                <span className="ml-auto flex h-4 w-7 items-center justify-end rounded-full bg-fg px-0.5">
                  <span className="size-3 rounded-full bg-bg" />
                </span>
              </div>
            </Shot>
          }
        />
        <Step
          {...bind("fix")}
          title="Görüntü takılıyorsa"
          text="Sağ üstteki sinyal simgesi bağlantı durumunu gösterir. Ayarlar > Sorun giderme bölümünden otomatik düzeltmeyi ve canlı durumu açabilirsin."
          shot={
            <Shot>
              <div className="flex gap-1.5">
                <Pill>Yayın</Pill>
                <Pill>Ses</Pill>
                <Pill strong>Sorun giderme</Pill>
              </div>
              <div className="mt-2.5 flex items-center gap-2 rounded-md bg-white/6 px-2.5 py-2 text-[11px] text-fg">
                Otomatik düzelt
                <span className="ml-auto flex h-4 w-7 items-center justify-end rounded-full bg-fg px-0.5">
                  <span className="size-3 rounded-full bg-bg" />
                </span>
              </div>
            </Shot>
          }
        />
      </div>
    </Dialog>
  );
}
