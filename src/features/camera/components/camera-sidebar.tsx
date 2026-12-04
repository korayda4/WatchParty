"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useLayoutEffect, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { usePersistedStore } from "@/core/lib/persisted-store";
import { cn } from "@/core/lib/cn";
import { Accordion } from "@/core/ui/accordion";
import { Card } from "@/core/ui/card";
import { cameraLayout } from "../camera-layout-store";
import { fitTiles, naturalHeight, type TileFit, type TileShape } from "../layout";
import { useElementSize } from "../use-camera-tiles";
import { CameraTile, type CameraTileModel } from "./camera-tile";

/** Space between the two pictures, and around them inside the card. */
const GAP = 6;
const PAD = 6;
/** Accordion header row and the card's border. */
const HEADER = 44;
const BORDER = 2;
/** Gap above the section and between it and the chat. */
const SECTION_GAP = 12;
/**
 * The chat never gets squeezed below this: the input plus about one message.
 * Chat ranks last, so the cameras may take nearly all the rest (messages also float over the stage).
 */
export const CHAT_MIN = 112;
const MIN_BOX = 72;
const KEY_STEP = 24;

const EASE = { duration: 0.28, ease: [0.22, 1, 0.36, 1] as const };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export type CameraSidebarLayout = {
  open: boolean;
  setOpen: (open: boolean) => void;
  fit: TileFit;
  dragging: boolean;
  /** Present while the section is shown and expanded. */
  splitter: {
    now: number;
    min: number;
    max: number;
    onPointerDown: (e: PointerEvent<HTMLElement>) => void;
    onPointerMove: (e: PointerEvent<HTMLElement>) => void;
    onPointerUp: (e: PointerEvent<HTMLElement>) => void;
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
    onDoubleClick: () => void;
  } | null;
};

/**
 * Sizes the sidebar's camera section: as tall as the pictures need at full
 * width (their real aspect ratio, stacked or side by side, whichever shows more),
 * never more than what leaves the chat its minimum, and scaled by the user's
 * splitter (remembered as a share of that natural height, so it fits one or two cameras).
 */
export function useCameraSidebarLayout(opts: {
  asideRef: RefObject<HTMLElement | null>;
  voiceRef: RefObject<HTMLElement | null>;
  shapes: TileShape[];
  enabled: boolean;
}): CameraSidebarLayout {
  const { asideRef, voiceRef, shapes, enabled } = opts;
  const aside = useElementSize(asideRef, enabled);
  const voice = useElementSize(voiceRef, enabled);
  const { scale } = usePersistedStore(cameraLayout);
  const [open, setOpen] = useState(true);
  const [drag, setDrag] = useState<{ startY: number; startBox: number; box: number } | null>(null);

  // Hidden by navigation mid-drag (the page is kept alive): don't come back stuck in a drag.
  useLayoutEffect(() => () => setDrag(null), []);

  const boxW = Math.max(0, aside.width - BORDER - PAD * 2);
  const natural = naturalHeight(shapes, boxW, GAP);
  const avail = aside.height - voice.height - SECTION_GAP * 2 - BORDER - HEADER - PAD - CHAT_MIN;
  const maxBox = Math.max(MIN_BOX, Math.min(natural, avail));
  const minBox = Math.min(MIN_BOX, maxBox);
  const box = clamp(drag?.box ?? scale * natural, minBox, maxBox);
  const fit = fitTiles(shapes, boxW, box, GAP);

  const commit = (b: number) => {
    if (natural <= 0) return;
    // Pulled all the way down: "as big as it gets", also after the window grows.
    cameraLayout.set({ scale: b >= maxBox - 4 ? 1 : clamp(b / natural, 0.05, 1) });
  };

  const shown = shapes.length > 0 && open && enabled;
  return {
    open,
    setOpen,
    fit,
    dragging: !!drag,
    splitter: shown
      ? {
          now: Math.round(fit.height),
          min: Math.round(minBox),
          max: Math.round(maxBox),
          onPointerDown: (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            setDrag({ startY: e.clientY, startBox: fit.height, box: fit.height });
          },
          onPointerMove: (e) => {
            if (!drag) return;
            setDrag({ ...drag, box: clamp(drag.startBox + e.clientY - drag.startY, minBox, maxBox) });
          },
          onPointerUp: () => {
            if (!drag) return;
            commit(drag.box);
            setDrag(null);
          },
          onKeyDown: (e) => {
            const delta = e.key === "ArrowUp" ? -KEY_STEP : e.key === "ArrowDown" ? KEY_STEP : 0;
            if (e.key === "Enter" || e.key === "Home") cameraLayout.set({ scale: 1 });
            else if (delta) commit(clamp(fit.height + delta, minBox, maxBox));
            else return;
            e.preventDefault();
          },
          onDoubleClick: () => cameraLayout.set({ scale: 1 }),
        }
      : null,
  };
}

/**
 * "Görüntü": the sidebar section between the voice panel and the chat. Appears
 * (smoothly) only while someone's camera is on; the chat gives up the room.
 */
export function CameraSection({
  layout,
  tiles,
  onAspect,
}: {
  layout: CameraSidebarLayout;
  tiles: CameraTileModel[];
  onAspect: (id: CameraTileModel["id"], aspect: number) => void;
}) {
  const transition = layout.dragging ? { duration: 0 } : EASE;
  return (
    <AnimatePresence initial={false}>
      {tiles.length > 0 && (
        <motion.div
          key="cameras"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={EASE}
          className="shrink-0 overflow-hidden"
        >
          <div className="pt-3">
            <Card padding="none">
              <Accordion
                title="Görüntü"
                meta={`${tiles.length} kamera`}
                open={layout.open}
                onOpenChange={layout.setOpen}
              >
                <div className="px-1.5 pb-1.5">
                  <motion.div
                    initial={false}
                    animate={{ height: layout.fit.height }}
                    transition={transition}
                    className={cn("flex items-center justify-center gap-1.5", layout.fit.direction === "row" ? "flex-row" : "flex-col")}
                  >
                    {layout.fit.tiles.map((p) => {
                      const tile = tiles.find((t) => t.id === p.id);
                      if (!tile) return null;
                      return (
                        <motion.div
                          key={p.id}
                          initial={false}
                          animate={{ width: p.width, height: p.height }}
                          transition={transition}
                          className="shrink-0"
                        >
                          <CameraTile tile={tile} onAspect={onAspect} />
                        </motion.div>
                      );
                    })}
                  </motion.div>
                </div>
              </Accordion>
            </Card>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Drag handle between the cameras and the chat (double-click or Enter resets). */
export function CameraSplitter({ layout, className }: { layout: CameraSidebarLayout; className?: string }) {
  const s = layout.splitter;
  if (!s) return null;
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label="Görüntü alanının yüksekliği"
      aria-valuemin={s.min}
      aria-valuemax={s.max}
      aria-valuenow={s.now}
      tabIndex={0}
      title="Sürükle: görüntü alanını boyutlandır. Çift tıkla: sıfırla."
      onPointerDown={s.onPointerDown}
      onPointerMove={s.onPointerMove}
      onPointerUp={s.onPointerUp}
      onPointerCancel={s.onPointerUp}
      onKeyDown={s.onKeyDown}
      onDoubleClick={s.onDoubleClick}
      className={cn("group z-1 flex cursor-row-resize touch-none items-center justify-center outline-none", className)}
    >
      <span
        className={cn(
          "h-1 w-10 rounded-md bg-line transition-colors group-hover:bg-subtle group-focus-visible:bg-muted",
          layout.dragging && "bg-muted",
        )}
      />
    </div>
  );
}
