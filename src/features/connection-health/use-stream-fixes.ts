"use client";

import { useCallback, useEffect } from "react";
import { useLatest } from "@/core/hooks/use-latest";
import type { MessageBus } from "@/core/realtime/contracts";
import { toast } from "@/core/ui/toast";
import type { RoomMessage, StreamFix } from "@/features/room/protocol";
import { BUFFER_ORDER, BUFFER_PRESETS, QUALITY_PRESETS, mediaPrefs } from "@/features/settings/media-prefs";

export type FixSource = "manual" | "auto" | "friend";

export const FIX_LABELS: Record<StreamFix, string> = {
  restart: "Yayını yenile",
  "raise-buffer": "Tamponu artır",
  "hardware-codec": "Kodlayıcıyı değiştir",
  "lower-fps": "30 fps'e geç",
  "priority-detail": "Netliği koru",
  "lower-quality": "Kaliteyi bir kademe düşür",
};

const isFix = (x: unknown): x is StreamFix => typeof x === "string" && x in FIX_LABELS;

/** The viewer owns its playout buffer; everything else is the sharer's encoder. */
const runsOnViewer = (fix: StreamFix) => fix === "raise-buffer";

function doneText(fix: StreamFix) {
  const p = mediaPrefs.get();
  switch (fix) {
    case "restart":
      return "Yayın yenilendi, bant genişliği yeniden ölçülüyor.";
    case "raise-buffer":
      return `Takılmayı azaltmak için tampon artırıldı (${BUFFER_PRESETS[p.streamBuffer].label}).`;
    case "hardware-codec":
      return "Kodlayıcı değiştirildi, yayın kesintisiz yenilendi.";
    case "lower-fps":
      return "İşlemciyi rahatlatmak için 30 fps'e geçildi, çözünürlük korunuyor.";
    case "priority-detail":
      return "Netlik öncelikli moda geçildi, çözünürlük sabit kalacak.";
    case "lower-quality":
      return `Yayın kalitesi ${QUALITY_PRESETS[p.streamQuality].label} yapıldı.`;
  }
}

const PREFIX: Record<FixSource, string> = { manual: "", auto: "Otomatik: ", friend: "Arkadaşının isteğiyle: " };

/**
 * Runs stream fixes on whichever side can carry them out. Pressing a fix that
 * belongs to the friend's side sends it to them, so one person can steer the
 * whole stream from their own screen.
 */
export function useStreamFixes(opts: {
  bus: MessageBus<RoomMessage>;
  sharing: "me" | "friend" | null;
  adjustShare: (fix: StreamFix) => Promise<boolean>;
}) {
  const latest = useLatest(opts);

  const canRunHere = useCallback(
    (fix: StreamFix) => (runsOnViewer(fix) ? latest.current.sharing === "friend" : latest.current.sharing === "me"),
    [latest],
  );

  const applyHere = useCallback(
    async (fix: StreamFix, source: FixSource) => {
      let ok = false;
      if (fix === "raise-buffer") {
        const next = BUFFER_ORDER[BUFFER_ORDER.indexOf(mediaPrefs.get().streamBuffer) + 1];
        if (next) {
          mediaPrefs.set({ streamBuffer: next });
          ok = true;
        }
      } else {
        ok = await latest.current.adjustShare(fix);
      }
      if (ok) toast.show(PREFIX[source] + doneText(fix), "success");
      else if (source === "manual") toast.show(`${FIX_LABELS[fix]}: zaten en uygun ayarda.`, "info");
      return ok;
    },
    [latest],
  );

  /** Run here, or ask the friend when the fix lives on their side. */
  const applyFix = useCallback(
    async (fix: StreamFix, source: FixSource = "manual") => {
      if (canRunHere(fix)) return applyHere(fix, source);
      if (source !== "manual" || !latest.current.sharing) return false;
      latest.current.bus.send({ t: "fix-request", fix });
      toast.show(`"${FIX_LABELS[fix]}" arkadaşının tarafında uygulanıyor.`, "info");
      return true;
    },
    [canRunHere, applyHere, latest],
  );

  const { bus } = opts;
  useEffect(
    () =>
      bus.on("fix-request", (m) => {
        if (isFix(m.fix) && canRunHere(m.fix)) void applyHere(m.fix, "friend");
      }),
    [bus, canRunHere, applyHere],
  );

  return { applyFix, canRunHere };
}
