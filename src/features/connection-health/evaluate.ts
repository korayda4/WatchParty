import type { MediaStats } from "@/core/realtime/contracts";
import type { HealthReport, StreamFix } from "@/features/room/protocol";

export type HealthLevel = "unknown" | "good" | "fair" | "poor" | "offline";
export type IssueSide = "me" | "friend" | "path";

export type Issue = {
  id: string;
  severity: "info" | "warn" | "bad";
  side: IssueSide;
  title: string;
  detail: string;
  fixes: StreamFix[];
};

export type HealthInput = {
  connected: boolean;
  pingMs: number | null;
  /** Who is sharing the screen right now. */
  sharing: "me" | "friend" | null;
  local: HealthReport;
  remote: HealthReport | null;
};

export type Health = { level: HealthLevel; issues: Issue[]; headline: string };

const pct = (v: number) => `%${v.toFixed(v < 10 ? 1 : 0)}`;
const res = (h: number | null) => (h ? `${h}p` : "?");

/** Freezes only mean something while the picture is actually moving (a paused film produces no frames). */
const moving = (sender: MediaStats | null | undefined) => !sender || sender.sourceFps === null || sender.sourceFps >= 10;

export function evaluate(i: HealthInput): Health {
  if (!i.connected) return { level: "offline", issues: [], headline: "Arkadaşın bağlı değil" };

  const issues: Issue[] = [];
  const sharerOut = i.sharing === "me" ? i.local.screen : i.sharing === "friend" ? i.remote?.screen : null;
  const viewerIn = i.sharing === "me" ? i.remote?.screen : i.sharing === "friend" ? i.local.screen : null;
  const sharerSide: IssueSide = i.sharing === "me" ? "me" : "friend";
  const viewerSide: IssueSide = i.sharing === "me" ? "friend" : "me";
  const sharerWho = sharerSide === "me" ? "Senin bilgisayarın" : "Arkadaşının bilgisayarı";

  // ---- path ----
  const route = i.local.screen?.route ?? i.local.voice?.route ?? null;
  if (route === "relay") {
    issues.push({
      id: "relay",
      severity: i.sharing ? "warn" : "info",
      side: "path",
      title: "Bağlantı röle sunucusundan geçiyor",
      detail:
        "Doğrudan bağlantı kurulamadı (modem/güvenlik duvarı). Ücretsiz röle sunucusu yayın hızını sınırlayabilir. Farklı bir ağ ya da modemde UPnP açmak doğrudan bağlantıyı sağlayabilir.",
      fixes: i.sharing ? ["restart"] : [],
    });
  }

  const rtt = i.pingMs ?? i.local.voice?.rttMs ?? null;
  if (rtt !== null && rtt > 250) {
    issues.push({
      id: "rtt",
      severity: rtt > 500 ? "bad" : "warn",
      side: "path",
      title: `Gecikme yüksek (${Math.round(rtt)} ms)`,
      detail: "Konuşurken gecikme hissedilebilir. Senkron oynatma bu gecikmeyi otomatik telafi ediyor.",
      fixes: [],
    });
  }

  // ---- the stream, as the viewer receives it ----
  if (viewerIn) {
    const who = viewerSide === "me" ? "Sana gelen" : "Arkadaşına giden";
    if (viewerIn.lossPct !== null && viewerIn.lossPct > 2) {
      issues.push({
        id: "loss",
        severity: viewerIn.lossPct > 6 ? "bad" : "warn",
        side: viewerSide,
        title: `${who} yayında paket kaybı (${pct(viewerIn.lossPct)})`,
        detail:
          "Görüntü bozulabilir ya da donabilir. Çoğunlukla Wi‑Fi kaynaklıdır: kablo, modeme yakınlık ya da 5 GHz ağ yardımcı olur. Tampon artırmak takılmayı azaltır.",
        fixes: ["raise-buffer", "restart"],
      });
    }
    if (viewerIn.jitterMs !== null && viewerIn.jitterMs > 30) {
      issues.push({
        id: "jitter",
        severity: viewerIn.jitterMs > 80 ? "bad" : "warn",
        side: viewerSide,
        title: `${who} yayında dalgalanma (${Math.round(viewerIn.jitterMs)} ms)`,
        detail: "Paketler düzensiz aralıklarla geliyor. Daha büyük tampon görüntüyü akıcı tutar.",
        fixes: ["raise-buffer"],
      });
    }
  }

  const viewerFreezes = viewerSide === "me" ? i.local.recentFreezes : (i.remote?.recentFreezes ?? 0);
  if (i.sharing && viewerFreezes > 0 && moving(sharerOut)) {
    issues.push({
      id: "freeze",
      severity: viewerFreezes >= 3 ? "bad" : "warn",
      side: viewerSide,
      title: viewerSide === "me" ? "Yayın sende takılıyor" : "Yayın arkadaşında takılıyor",
      detail: "Son saniyelerde görüntü donup açıldı. Tampon artırılırsa takılmalar azalır.",
      fixes: ["raise-buffer", "restart"],
    });
  }

  // ---- the stream, as the sharer encodes it ----
  if (sharerOut) {
    const cpuStreak = sharerSide === "me" ? i.local.cpuStreak : (i.remote?.cpuStreak ?? 0);
    const downscaled =
      sharerOut.height !== null && sharerOut.sourceHeight !== null && sharerOut.height < sharerOut.sourceHeight * 0.75;
    const slowed =
      sharerOut.fps !== null && sharerOut.sourceFps !== null && sharerOut.sourceFps >= 20 && sharerOut.fps < sharerOut.sourceFps * 0.6;

    if (sharerOut.limitation === "cpu" && cpuStreak >= 2) {
      issues.push({
        id: "cpu",
        severity: downscaled || slowed ? "bad" : "warn",
        side: sharerSide,
        title: `${sharerWho} görüntüyü kodlamaya yetişemiyor`,
        detail:
          sharerOut.hardware === false
            ? "Kodlama işlemcide (yazılımla) yapılıyor ve işlemci yetmiyor, tarayıcı kaliteyi düşürüyor. Donanım hızlandırmalı kodlayıcı ya da 30 fps bunu çözer."
            : "İşlemci yoğun. 30 fps ya da Netlik önceliği görüntüyü keskin tutar.",
        fixes: sharerOut.hardware === false ? ["hardware-codec", "lower-fps", "priority-detail"] : ["lower-fps", "priority-detail"],
      });
    } else if (sharerOut.limitation === "bandwidth") {
      const kbps = sharerOut.kbps ?? 0;
      issues.push({
        id: "bandwidth",
        severity: kbps > 0 && kbps < 2000 ? "bad" : "warn",
        side: "path",
        title: "Yayın için bant genişliği yetmiyor",
        detail: `Şu an ${(kbps / 1000).toFixed(1)} Mbit/sn gidebiliyor. Paylaşanın yükleme ya da izleyenin indirme hızı sınırda, veya bağlantı röle üzerinden. Yayını yenilemek bant genişliğini yeniden ölçer.`,
        fixes: ["restart", "lower-quality"],
      });
    } else if (downscaled) {
      issues.push({
        id: "downscale",
        severity: "warn",
        side: sharerSide,
        title: `Çözünürlük düşürülüyor (${res(sharerOut.sourceHeight)} → ${res(sharerOut.height)})`,
        detail: "Tarayıcı akıcılığı korumak için çözünürlüğü düşürüyor. Netlik önceliği çözünürlüğü sabit tutar.",
        fixes: ["priority-detail", "restart"],
      });
    } else if (slowed) {
      issues.push({
        id: "fps",
        severity: "warn",
        side: sharerSide,
        title: `Kare hızı düşük (${Math.round(sharerOut.fps!)} fps)`,
        detail: "Görüntü keskin ama hareket takılabilir. Akıcılık önceliği kare hızını korur.",
        fixes: ["restart"],
      });
    }
  }

  const worst = issues.some((x) => x.severity === "bad") ? "poor" : issues.some((x) => x.severity === "warn") ? "fair" : null;
  const measured = rtt !== null || !!i.local.voice || !!i.local.screen;
  const level: HealthLevel = worst ?? (measured ? "good" : "unknown");
  const top = issues.find((x) => x.severity !== "info");
  const headline =
    level === "good" ? "Bağlantı iyi" : level === "unknown" ? "Bağlantı ölçülüyor" : (top?.title ?? "Bağlantı sorunlu");
  return { level, issues, headline };
}
