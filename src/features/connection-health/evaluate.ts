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

/** Freezes within the recent window (a few samples) before the picture counts as stuttering. */
const FREEZES_WARN = 2;
const FREEZES_BAD = 4;
/** Share of received frames thrown away before display that makes motion look jerky. */
const DROPPED_WARN_PCT = 20;
/** Ping at which talking starts to feel laggy. */
const RTT_INFO_MS = 250;
const RTT_WARN_MS = 600;

const pct = (v: number) => `%${v.toFixed(v < 10 ? 1 : 0)}`;
const res = (h: number | null) => (h ? `${h}p` : "?");

/** Freezes only mean something while the picture is actually moving (a paused film produces no frames). */
const moving = (sender: MediaStats | null | undefined) => !sender || sender.sourceFps === null || sender.sourceFps >= 10;

/**
 * Turns both sides' measurements into one verdict.
 *
 * Only what the viewer can actually see (freezes, dropped frames, a collapsing
 * frame rate) raises the level. Network numbers such as loss, jitter, a relay
 * route or a bandwidth-limited encoder are listed for context, but they stay
 * informational while the stream is absorbing them, so a watchable stream is
 * never labelled "bad".
 */
export function evaluate(i: HealthInput): Health {
  if (!i.connected) return { level: "offline", issues: [], headline: "Arkadaşın bağlı değil" };

  const issues: Issue[] = [];
  const sharerOut = i.sharing === "me" ? i.local.screen : i.sharing === "friend" ? i.remote?.screen : null;
  const viewerIn = i.sharing === "me" ? i.remote?.screen : i.sharing === "friend" ? i.local.screen : null;
  const sharerSide: IssueSide = i.sharing === "me" ? "me" : "friend";
  const viewerSide: IssueSide = i.sharing === "me" ? "friend" : "me";
  const sharerWho = sharerSide === "me" ? "Senin bilgisayarın" : "Arkadaşının bilgisayarı";
  const motion = moving(sharerOut);

  // ---- what the viewer sees ----
  const viewerFreezes = viewerSide === "me" ? i.local.recentFreezes : (i.remote?.recentFreezes ?? 0);
  const stuttering = !!i.sharing && motion && viewerFreezes >= FREEZES_WARN;
  if (stuttering) {
    issues.push({
      id: "freeze",
      severity: viewerFreezes >= FREEZES_BAD ? "bad" : "warn",
      side: viewerSide,
      title: viewerSide === "me" ? "Yayın sende takılıyor" : "Yayın arkadaşında takılıyor",
      detail:
        "Son saniyelerde görüntü birkaç kez donup açıldı. Tamponu artırmak takılmayı azaltır; sürerse kaliteyi bir kademe düşürmek bağlantıyı rahatlatır.",
      fixes: ["raise-buffer", "lower-quality", "restart"],
    });
  }

  const dropped = viewerIn?.droppedPct ?? null;
  const jerky = !!i.sharing && motion && dropped !== null && dropped > DROPPED_WARN_PCT;
  if (jerky) {
    issues.push({
      id: "dropped",
      severity: "warn",
      side: viewerSide,
      title: `Kareler atlanıyor (${pct(dropped)})`,
      detail:
        "Görüntü geliyor ama bazı kareler gösterilemeden atlanıyor, hareket kesik görünebilir. Genelde izleyen bilgisayar yoğunken olur. 30 fps yükü yarıya indirir.",
      fixes: ["lower-fps", "lower-quality"],
    });
  }

  // Network context: explains a visible problem, otherwise it's just information.
  const visible = stuttering || jerky;
  const ctx = (bad = false): Issue["severity"] => (visible ? (bad ? "bad" : "warn") : "info");

  // ---- path ----
  const route = i.local.screen?.route ?? i.local.voice?.route ?? null;
  if (route === "relay") {
    issues.push({
      id: "relay",
      severity: i.sharing ? ctx() : "info",
      side: "path",
      title: "Bağlantı röle sunucusundan geçiyor",
      detail:
        "Doğrudan bağlantı kurulamadı (modem/güvenlik duvarı). Röle sunucusu yayın hızını sınırlayabilir. Farklı bir ağ ya da modemde UPnP açmak doğrudan bağlantıyı sağlayabilir.",
      fixes: i.sharing ? ["restart"] : [],
    });
  }

  const rtt = i.pingMs ?? i.local.voice?.rttMs ?? null;
  if (rtt !== null && rtt > RTT_INFO_MS) {
    issues.push({
      id: "rtt",
      severity: rtt > RTT_WARN_MS ? "warn" : "info",
      side: "path",
      title: `Ping yüksek (${Math.round(rtt)} ms)`,
      detail: "Konuşurken gecikme hissedilebilir. Yayını etkilemez; senkron oynatma bu gecikmeyi otomatik telafi ediyor.",
      fixes: [],
    });
  }

  if (viewerIn) {
    const who = viewerSide === "me" ? "Sana gelen" : "Arkadaşına giden";
    if (viewerIn.lossPct !== null && viewerIn.lossPct > 2) {
      issues.push({
        id: "loss",
        severity: ctx(viewerIn.lossPct > 6),
        side: viewerSide,
        title: `${who} yayında paket kaybı (${pct(viewerIn.lossPct)})`,
        detail:
          "Kayıplar yeniden gönderimle telafi ediliyor. Görüntü takılırsa sebebi çoğunlukla Wi‑Fi'dır: kablo, modeme yakınlık ya da 5 GHz ağ yardımcı olur.",
        fixes: visible ? ["raise-buffer", "restart"] : [],
      });
    }
    if (viewerIn.jitterMs !== null && viewerIn.jitterMs > 50) {
      issues.push({
        id: "jitter",
        severity: ctx(),
        side: viewerSide,
        title: `${who} yayında dalgalanma (${Math.round(viewerIn.jitterMs)} ms)`,
        detail: "Paketler düzensiz aralıklarla geliyor; tampon bunu emiyor. Takılma olursa tamponu artırmak görüntüyü akıcı tutar.",
        fixes: visible ? ["raise-buffer"] : [],
      });
    }
  }

  // ---- the sharer's encoder ----
  if (sharerOut) {
    const cpuStreak = sharerSide === "me" ? i.local.cpuStreak : (i.remote?.cpuStreak ?? 0);
    const downscaled =
      sharerOut.height !== null && sharerOut.sourceHeight !== null && sharerOut.height < sharerOut.sourceHeight * 0.75;
    const slowed =
      sharerOut.fps !== null && sharerOut.sourceFps !== null && sharerOut.sourceFps >= 20 && sharerOut.fps < sharerOut.sourceFps * 0.6;

    if (slowed) {
      issues.push({
        id: "fps",
        severity: "warn",
        side: sharerSide,
        title: `Kare hızı düştü (${Math.round(sharerOut.fps!)} / ${Math.round(sharerOut.sourceFps!)} fps)`,
        detail:
          sharerOut.limitation === "cpu"
            ? `${sharerWho} görüntüyü kodlamaya yetişemiyor. Donanım kodlayıcı ya da 30 fps bunu çözer.`
            : "Paylaşan taraf kareleri zamanında gönderemiyor, hareket takılabilir.",
        fixes: sharerOut.hardware === false ? ["hardware-codec", "lower-fps"] : ["lower-fps", "restart"],
      });
    } else if (sharerOut.limitation === "cpu" && cpuStreak >= 2) {
      issues.push({
        id: "cpu",
        severity: downscaled ? "warn" : "info",
        side: sharerSide,
        title: `${sharerWho} kodlamada zorlanıyor`,
        detail:
          sharerOut.hardware === false
            ? "Kodlama işlemcide (yazılımla) yapılıyor. Donanım hızlandırmalı kodlayıcı işlemciyi rahatlatır."
            : "İşlemci yoğun. Şimdilik görüntü etkilenmiyor; etkilenirse 30 fps yükü yarıya indirir.",
        fixes: sharerOut.hardware === false ? ["hardware-codec", "lower-fps"] : ["lower-fps"],
      });
    } else if (sharerOut.limitation === "bandwidth" && downscaled) {
      const kbps = sharerOut.kbps ?? 0;
      issues.push({
        id: "bandwidth",
        severity: "warn",
        side: "path",
        title: "Bant genişliği yüzünden çözünürlük düştü",
        detail: `Şu an ${(kbps / 1000).toFixed(1)} Mbit/sn gidebiliyor. Paylaşanın yükleme ya da izleyenin indirme hızı sınırda, veya bağlantı röle üzerinden. Sabit öncelik çözünürlüğü korur.`,
        fixes: ["restart", "lower-quality"],
      });
    } else if (downscaled) {
      issues.push({
        id: "downscale",
        severity: "info",
        side: sharerSide,
        title: `Çözünürlük uyarlanıyor (${res(sharerOut.sourceHeight)} → ${res(sharerOut.height)})`,
        detail: "Tarayıcı akıcılığı korumak için çözünürlüğü düşürüyor. Sabit ya da Netlik önceliği çözünürlüğü korur.",
        fixes: ["priority-detail"],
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

/**
 * The same verdict with every problem demoted to information. Used while a
 * problem hasn't lasted long enough to be worth interrupting anyone.
 */
export function calm(h: Health): Health {
  return {
    level: "good",
    headline: "Bağlantı iyi",
    issues: h.issues.map((x) => (x.severity === "info" ? x : { ...x, severity: "info" })),
  };
}
