"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useOverlayRoot } from "@/core/hooks/use-fullscreen";
import { cn } from "@/core/lib/cn";
import { BandClose, BrandBand, IconBadge, type BadgeIcon, type Tint } from "./brand-band";
import { Button } from "./button";
import { ArrowLeft, ArrowRight } from "./icons";
import { Wordmark } from "./wordmark";

/**
 * Spotlight tour: dims the page, cuts a lit window around one element at a time and
 * explains it in a card beside it. Elements opt in with `data-tour="<name>"`.
 */

export type TourIcon = BadgeIcon;

export type TourStep = {
  id: string;
  /** `data-tour` names to light up, in order of preference: the first one on screen wins. Empty: a centred card. */
  targets: string[];
  title: string;
  text: string;
  /** Picture on the card's badge. */
  icon?: TourIcon;
  /** Two colours for the badge gradient and the header glow. */
  tint?: Tint;
};

/** Space between the element and the edge of the lit window. */
const PAD = 8;
/** Space between the lit window and the card. */
const GAP = 14;
/** Closest the card comes to the edge of the screen. */
const MARGIN = 12;
const EASE = [0.22, 1, 0.36, 1] as const;

type Box = { top: number; left: number; width: number; height: number };
type Side = "top" | "bottom" | "left" | "right" | "center";
type Layout = { spot: Box | null; cardW: number; cardH: number; vw: number; vh: number };

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max));

/** Header heights: the welcome card gets a hero, the steps a band. */
const HERO_H = 148;
const BAND_H = 86;

function findTarget(names: string[]): HTMLElement | null {
  for (const name of names) {
    for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)) {
      const r = el.getBoundingClientRect();
      // Hidden by opacity counts as not there (e.g. the link box that only shows on hover).
      const shown = el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true;
      if (r.width > 0 && r.height > 0 && shown) return el;
    }
  }
  return null;
}

/** The steps that have something to show right now (no screen sharing on a phone, no invite link for a guest…). */
export function availableSteps(steps: TourStep[]): TourStep[] {
  return steps.filter((s) => !s.targets.length || findTarget(s.targets));
}

const sameBox = (a: Box | null, b: Box | null) =>
  a === b || (!!a && !!b && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height);
const sameLayout = (a: Layout, b: Layout) =>
  sameBox(a.spot, b.spot) && a.cardW === b.cardW && a.cardH === b.cardH && a.vw === b.vw && a.vh === b.vh;

/** Where the card goes: the first side with room for it, else over the bottom of the screen. */
function placeCard({ spot, cardW, cardH, vw, vh }: Layout): { side: Side; top: number; left: number; arrow: number } {
  const centred = { side: "center" as const, top: (vh - cardH) / 2, left: (vw - cardW) / 2, arrow: 0 };
  if (!spot) return centred;
  const right = spot.left + spot.width;
  const bottom = spot.top + spot.height;
  const cx = spot.left + spot.width / 2;
  const cy = spot.top + spot.height / 2;

  if (vh - bottom >= cardH + GAP + MARGIN || spot.top >= cardH + GAP + MARGIN) {
    const side = vh - bottom >= cardH + GAP + MARGIN ? "bottom" : "top";
    const left = clamp(cx - cardW / 2, MARGIN, vw - cardW - MARGIN);
    return { side, top: side === "bottom" ? bottom + GAP : spot.top - GAP - cardH, left, arrow: clamp(cx - left, 20, cardW - 20) };
  }
  if (vw - right >= cardW + GAP + MARGIN || spot.left >= cardW + GAP + MARGIN) {
    const side = vw - right >= cardW + GAP + MARGIN ? "right" : "left";
    const top = clamp(cy - cardH / 2, MARGIN, vh - cardH - MARGIN);
    return { side, top, left: side === "right" ? right + GAP : spot.left - GAP - cardW, arrow: clamp(cy - top, 20, cardH - 20) };
  }
  // A big element (the player on a phone): the card sits over its lower part.
  return { side: "center", top: vh - cardH - MARGIN, left: (vw - cardW) / 2, arrow: 0 };
}

/** The little pointer on the card's edge, towards the lit element. */
const ARROW_CLASS: Record<Exclude<Side, "center">, string> = {
  bottom: "-top-[7px] border-t border-l",
  top: "-bottom-[7px] border-r border-b",
  right: "-left-[7px] border-b border-l",
  left: "-right-[7px] border-t border-r",
};

export function Tour({
  steps,
  onClose,
  hidden = false,
  doneLabel = "Bitir",
}: {
  steps: TourStep[];
  /** Finished, skipped or closed with Esc. */
  onClose: () => void;
  /** Steps aside for something more important (e.g. a join request) without losing its place. */
  hidden?: boolean;
  doneLabel?: string;
}) {
  const root = useOverlayRoot();
  const still = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [layout, setLayout] = useState<Layout>({ spot: null, cardW: 0, cardH: 0, vw: 0, vh: 0 });
  const cardRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const textId = useId();

  const step = steps[Math.min(index, steps.length - 1)];
  const last = index >= steps.length - 1;

  const go = useCallback(
    (delta: number) => {
      const nextIndex = index + delta;
      if (nextIndex < 0) return;
      if (nextIndex >= steps.length) return onClose();
      setDirection(delta);
      setIndex(nextIndex);
    },
    [index, steps.length, onClose],
  );

  // Follow the element every frame: layouts shift (sidebar, resize, fullscreen), and the spotlight glides along.
  useEffect(() => {
    if (hidden || !step) return;
    let frame = 0;
    const measure = () => {
      const el = step.targets.length ? findTarget(step.targets) : null;
      const r = el?.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const spot = r
        ? {
            top: Math.round(Math.max(r.top - PAD, 4)),
            left: Math.round(Math.max(r.left - PAD, 4)),
            width: Math.round(Math.min(r.width + PAD * 2, vw - 8)),
            height: Math.round(Math.min(r.height + PAD * 2, vh - 8)),
          }
        : null;
      const next: Layout = {
        spot,
        cardW: cardRef.current?.offsetWidth ?? 0,
        cardH: cardRef.current?.offsetHeight ?? 0,
        vw,
        vh,
      };
      setLayout((prev) => (sameLayout(prev, next) ? prev : next));
      frame = requestAnimationFrame(measure);
    };
    frame = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(frame);
  }, [hidden, step]);

  // Keyboard: arrows step, Esc closes, Tab stays inside the card.
  useEffect(() => {
    if (hidden) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "Tab") {
        const focusable = [...(cardRef.current?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? [])];
        if (!focusable.length) return;
        const at = focusable.indexOf(document.activeElement as HTMLElement);
        const to = e.shiftKey ? (at <= 0 ? focusable.length - 1 : at - 1) : at === focusable.length - 1 ? 0 : at + 1;
        focusable[to]?.focus();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [hidden, go, onClose]);

  // Keyboard focus follows the steps; it goes back where it was when the tour ends.
  useEffect(() => {
    if (!hidden) cardRef.current?.querySelector<HTMLElement>("[data-tour-primary]")?.focus({ preventScroll: true });
  }, [hidden, index]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    return () => before?.focus?.({ preventScroll: true });
  }, []);

  if (!root || hidden || !step) return null;

  const measured = layout.cardH > 0;
  // A step without anything to light up (the welcome) gets the big header.
  const hero = !step.targets.length;
  const card = placeCard(layout);
  const spot = layout.spot ?? { top: layout.vh / 2, left: layout.vw / 2, width: 0, height: 0 };
  const glide = "duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)]";

  return createPortal(
    <div className="fixed inset-0 z-[90]">
      {/* Takes every click: the page waits under the tour. */}
      <div aria-hidden className="absolute inset-0" />
      {/* The lit window: a huge shadow darkens everything around it. */}
      <div
        aria-hidden
        className={cn("pointer-events-none fixed rounded-[10px] transition-[top,left,width,height]", glide)}
        style={{
          ...spot,
          boxShadow: layout.spot
            ? "0 0 0 1.5px rgb(255 255 255 / 0.85), 0 0 0 6px rgb(255 255 255 / 0.08), 0 0 0 200vmax rgb(5 6 7 / 0.74)"
            : "0 0 0 200vmax rgb(5 6 7 / 0.74)",
        }}
      >
        {layout.spot && <span className="tour-ring absolute inset-0 rounded-[10px]" />}
      </div>

      <motion.div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={textId}
        initial={still ? false : { opacity: 0, scale: 0.96 }}
        animate={{ opacity: measured ? 1 : 0, scale: measured ? 1 : 0.96 }}
        transition={{ duration: 0.3, ease: EASE }}
        className={cn("fixed w-[min(340px,calc(100vw-24px))]", measured && "transition-[top,left]", glide)}
        style={{ top: card.top, left: card.left }}
      >
        {card.side !== "center" && (
          <span
            aria-hidden
            className={cn(
              "absolute size-3.5 rotate-45 border-white/10",
              // Above the card's header the pointer takes the header's colour.
              card.side === "bottom" ? "bg-[#121419]" : "bg-surface",
              ARROW_CLASS[card.side],
            )}
            style={card.side === "top" || card.side === "bottom" ? { left: card.arrow - 7 } : { top: card.arrow - 7 }}
          />
        )}

        <div className="relative overflow-hidden rounded-[14px] border border-white/10 bg-surface shadow-float">
          <TourHeader step={step} hero={hero} index={index} total={steps.length} onClose={onClose} />
          {/* The step's picture, half over the header: pops in on each step and floats gently. */}
          <IconBadge
            key={`badge:${step.id}`}
            icon={step.icon}
            tint={step.tint}
            size={hero ? "lg" : "md"}
            float
            sprinkles
            className="absolute z-10"
            style={hero ? { top: HERO_H - 32, left: "50%", marginLeft: -32 } : { top: BAND_H - 24, left: 16 }}
          />

          <motion.div
            key={step.id}
            className={cn("relative px-4", hero ? "pt-11 text-center" : "pt-8")}
            initial={still ? false : { opacity: 0, x: hero ? 0 : direction * 10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.28, ease: EASE }}
          >
            <h2 id={titleId} className="text-[15px] font-semibold text-fg">
              {step.title}
            </h2>
            <p id={textId} className="mt-1.5 text-[13px] leading-relaxed text-muted">
              {step.text}
            </p>
          </motion.div>

          <div className="relative flex items-center gap-2 p-4 pt-4">
            {!last && (
              <Button variant="ghost" size="sm" onClick={onClose} className="-ml-1.5">
                Turu geç
              </Button>
            )}
            <div className="ml-auto flex items-center gap-1.5">
              {index > 0 && (
                <Button variant="secondary" size="sm" onClick={() => go(-1)} aria-label="Önceki adım">
                  <ArrowLeft />
                </Button>
              )}
              <Button data-tour-primary variant="primary" size="sm" onClick={() => go(1)}>
                {last ? doneLabel : hero ? "Başla" : "İleri"}
                {!last && <ArrowRight />}
              </Button>
            </div>
          </div>
        </div>
        <span className="sr-only" aria-live="polite">
          Adım {index + 1} / {steps.length}: {step.title}
        </span>
      </motion.div>
    </div>,
    root,
  );
}

/** Colour glow, icon texture, story-style progress, the wordmark and the close button. */
function TourHeader({
  step,
  hero,
  index,
  total,
  onClose,
}: {
  step: TourStep;
  hero: boolean;
  index: number;
  total: number;
  onClose: () => void;
}) {
  return (
    <BrandBand
      tint={step.tint}
      height={hero ? HERO_H : BAND_H}
      hero={hero}
      className="transition-[height] duration-300 ease-out"
    >
      <div aria-hidden className="absolute inset-x-3 top-2.5 flex gap-1">
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={cn("h-[3px] flex-1 rounded-full transition-colors duration-300", i <= index ? "bg-white/90" : "bg-white/18")}
          />
        ))}
      </div>

      {hero ? (
        <div className="absolute inset-x-0 top-[38px] flex flex-col items-center gap-2">
          <Wordmark size="md" />
          <span className="text-xs text-white/55">Birlikte izlemenin en kolay yolu</span>
        </div>
      ) : (
        <Wordmark size="sm" className="absolute top-[26px] left-4 sm:text-[15px]" />
      )}

      <BandClose onClick={onClose} label="Turu kapat" className="top-[19px]" />
    </BrandBand>
  );
}
