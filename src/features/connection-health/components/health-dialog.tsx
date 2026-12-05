"use client";

import type { ReactNode } from "react";
import type { MediaStats } from "@/core/realtime/contracts";
import { cn } from "@/core/lib/cn";
import { Badge } from "@/core/ui/badge";
import { Button } from "@/core/ui/button";
import { Card } from "@/core/ui/card";
import { Dialog } from "@/core/ui/dialog";
import { Field } from "@/core/ui/form-controls";
import { CheckCircle, Info, Restart, SignalFull, Warning } from "@/core/ui/icons";
import { Switch } from "@/core/ui/switch";
import { levelLabel } from "@/features/camera/ladder";
import type { CameraReport, StreamFix } from "@/features/room/protocol";
import { mediaPrefs, useMediaPrefs } from "@/features/settings/media-prefs";
import type { Issue, IssueSide } from "../evaluate";
import { FIX_LABELS } from "../use-stream-fixes";
import type { HealthState } from "../use-connection-health";
import { LIMITATION_LABEL, fmtCodec, fmtKbps, fmtMs, fmtPct, fmtStream } from "../format";
import { LEVEL_META } from "./connection-indicator";

const SIDE_LABEL: Record<IssueSide, string> = {
  me: "Senin tarafın",
  friend: "Arkadaşının tarafı",
  path: "Aradaki bağlantı",
};

/** Troubleshooter: what's wrong, on whose side, and one-tap fixes. */
export function HealthDialog({
  open,
  onClose,
  health,
  friendName,
  applyFix,
  canRunHere,
}: {
  open: boolean;
  onClose: () => void;
  health: HealthState;
  friendName: string;
  applyFix: (fix: StreamFix) => Promise<boolean>;
  canRunHere: (fix: StreamFix) => boolean;
}) {
  const { autoFix } = useMediaPrefs();
  const m = LEVEL_META[health.level];

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Bağlantı ve yayın"
      description="Görüntü takılırsa sorunun hangi tarafta olduğu ve çözümü burada."
      icon={SignalFull}
      tint={["#30d158", "#64d2ff"]}
      className="sm:max-w-xl"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-1 pb-4">
        <div className="flex items-center gap-3 rounded-md border border-line bg-surface-2 p-3">
          <m.Icon weight="bold" className={cn("size-7 shrink-0", m.tone)} />
          <div className="min-w-0">
            <div className="text-[15px] font-semibold">{health.headline}</div>
            <div className="text-xs text-muted">
              {health.sharing === "me"
                ? "Ekranını paylaşıyorsun. Yayın kalitesini senin bilgisayarın ve bağlantın belirliyor."
                : health.sharing === "friend"
                  ? `${friendName} ekranını paylaşıyor.`
                  : "Şu an yayın yok. Paylaşım başlayınca yayın da burada izlenir."}
            </div>
          </div>
        </div>

        {health.issues.length === 0 ? (
          <div className="flex items-center gap-2.5 rounded-md border border-success/25 bg-success/8 p-3 text-[13px]">
            <CheckCircle weight="fill" className="size-4 shrink-0 text-success" />
            {health.level === "unknown" ? "Ölçüm yapılıyor, birkaç saniye sürer." : "Sorun görünmüyor."}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {health.issues.map((issue) => (
              <IssueCard key={issue.id} issue={issue} applyFix={applyFix} canRunHere={canRunHere} />
            ))}
          </div>
        )}

        <Card padding="none" className="divide-y divide-line">
          <Field label="Otomatik düzelt" hint="Takılma ve işlemci darboğazında ayarları kendiliğinden uyarlar, netliği korumaya çalışır.">
            <div className="flex justify-end">
              <Switch checked={autoFix} onCheckedChange={(v) => mediaPrefs.set({ autoFix: v })} aria-label="Otomatik düzelt" />
            </div>
          </Field>
          {health.sharing && (
            <Field label="Yayını yenile" hint="Yeni bağlantı kurar ve bant genişliğini baştan ölçer. İzleyen için kesintisiz.">
              <div className="flex justify-end">
                <Button size="sm" onClick={() => void applyFix("restart")}>
                  <Restart /> Yenile
                </Button>
              </div>
            </Field>
          )}
        </Card>

        <Details health={health} friendName={friendName} />
      </div>
    </Dialog>
  );
}

function IssueCard({
  issue,
  applyFix,
  canRunHere,
}: {
  issue: Issue;
  applyFix: (fix: StreamFix) => Promise<boolean>;
  canRunHere: (fix: StreamFix) => boolean;
}) {
  const Icon = issue.severity === "info" ? Info : Warning;
  const tone = issue.severity === "bad" ? "text-danger" : issue.severity === "warn" ? "text-warning" : "text-muted";
  return (
    <div className="flex items-start gap-2.5 rounded-md border border-line p-3">
      <Icon weight="fill" className={cn("mt-0.5 size-4 shrink-0", tone)} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] font-semibold">{issue.title}</span>
          <Badge className="h-5">{SIDE_LABEL[issue.side]}</Badge>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-muted">{issue.detail}</p>
        {issue.fixes.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {issue.fixes.map((fix, i) => (
              <Button key={fix} size="sm" variant={i === 0 ? "tinted" : "secondary"} onClick={() => void applyFix(fix)}>
                {FIX_LABELS[fix]}
                {!canRunHere(fix) && <span className="font-normal opacity-70">(arkadaşında)</span>}
              </Button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Details({ health, friendName }: { health: HealthState; friendName: string }) {
  const out = health.sharing === "me" ? health.local.screen : health.remote?.screen;
  const into = health.sharing === "me" ? health.remote?.screen : health.local.screen;
  const route = health.local.screen?.route ?? health.local.voice?.route ?? null;

  const rows: [string, ReactNode][] = [
    ["Gecikme", fmtMs(health.pingMs)],
    ["Bağlantı", route === "relay" ? "Röle sunucusu" : route === "direct" ? "Doğrudan (P2P)" : "—"],
  ];
  if (health.sharing) {
    const sender = health.sharing === "me" ? "sen" : friendName;
    rows.push(
      [`Gönderilen (${sender})`, fmtStream(out)],
      ["Kaynak", out?.sourceWidth ? `${out.sourceWidth}×${out.sourceHeight}, ${Math.round(out.sourceFps ?? 0)} fps` : "—"],
      ["Kodlayıcı", fmtCodec(out)],
      ["Sınırlayan", out?.limitation ? LIMITATION_LABEL[out.limitation] : "—"],
      ["Ulaşan", fmtStream(into)],
      ["Paket kaybı", fmtPct(into?.lossPct)],
      ["Dalgalanma", fmtMs(into?.jitterMs)],
      ["Tampon", fmtMs(into?.bufferMs)],
      ["Yayın sesi", fmtKbps(into?.audioKbps)],
    );
  }
  rows.push(["Sesli sohbet", voiceLine(health.local.voice)]);
  // Cameras: for context only. They step down on their own when the stream or the voice needs room.
  const mine = health.local.camera?.out;
  if (mine) rows.push(["Kameran", cameraLine(mine)]);
  const theirs = health.remote?.camera?.out;
  if (theirs) rows.push([`${friendName} kamerası`, cameraLine({ ...theirs, stats: health.local.camera?.in ?? theirs.stats })]);

  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="px-1 text-xs font-medium text-muted">Ayrıntılar</h3>
      <Card padding="none">
        <dl className="divide-y divide-line text-[13px]">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-4 px-4 py-2">
              <dt className="text-muted">{k}</dt>
              <dd className="text-right tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </section>
  );
}

function cameraLine(c: NonNullable<CameraReport["out"]>) {
  if (c.paused) return "Duraklatıldı, bağlantı yayına ayrıldı";
  const stream = fmtStream(c.stats);
  return stream === "—" ? `${levelLabel(c.level)} kademe` : `${levelLabel(c.level)} kademe · ${stream}`;
}

function voiceLine(s: MediaStats | null) {
  if (!s) return "—";
  return [fmtKbps(s.audioKbps), s.lossPct !== null ? `kayıp ${fmtPct(s.lossPct)}` : null].filter(Boolean).join(", ");
}
