"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/core/lib/cn";
import { Button } from "@/core/ui/button";
import { Spinner } from "@/core/ui/icons";
import { GameFrame, ScorePill } from "../../components/game-frame";
import type { GameSessionProps } from "../../contracts";
import { getGameById } from "../../registry";
import { playGameSound } from "../../sound";
import { useTurnGame } from "../../use-turn-game";
import {
  canPlayCard,
  CARD_COLOR_HEX,
  CARD_COLOR_LABEL,
  lastCardEngine,
  type CardColor,
  type CardValue,
  type UnoCard,
} from "./engine";

function valueLabel(v: CardValue): string {
  if (v === "skip") return "Ø";
  if (v === "reverse") return "⇄";
  if (v === "wild") return "✦";
  return v;
}

function CardSurface({
  card,
  playable,
  size = "md",
  className,
}: {
  card: UnoCard;
  playable?: boolean;
  size?: "md" | "lg";
  className?: string;
}) {
  const accent = card.color === "wild" ? "#e6e8eb" : CARD_COLOR_HEX[card.color];
  return (
    <div
      className={cn(
        "relative flex flex-col items-center justify-between overflow-hidden rounded-[8px] border bg-[#161a21] p-2 shadow-float select-none",
        size === "lg" ? "h-36 w-25" : "h-29 w-20 sm:h-33 sm:w-23",
        playable ? "opacity-100" : "opacity-55",
        className,
      )}
      style={{ borderColor: playable ? `${accent}cc` : "rgba(255,255,255,0.12)" }}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          background:
            card.color === "wild"
              ? "conic-gradient(from 45deg, #ff453a, #0a84ff, #30d158, #ff9f0a, #ff453a)"
              : `linear-gradient(155deg, ${accent}, transparent 76%)`,
        }}
      />
      <span className="relative self-start text-[11px] font-bold" style={{ color: accent }}>
        {valueLabel(card.value)}
      </span>
      <span
        className={cn("relative font-extrabold tracking-tight", size === "lg" ? "text-3xl" : "text-2xl")}
        style={{ color: accent }}
      >
        {valueLabel(card.value)}
      </span>
      <span className="relative self-end text-[11px] font-bold" style={{ color: accent }}>
        {valueLabel(card.value)}
      </span>
    </div>
  );
}

export function LastCardGame(session: GameSessionProps) {
  const def = getGameById("last-card")!;
  const game = useTurnGame("last-card", lastCardEngine, session);
  const state = game.state;

  const [pendingWildId, setPendingWildId] = useState<number | null>(null);

  const prevEvent = useRef<string | null>(null);
  useEffect(() => {
    if (!state || state.lastEvent === prevEvent.current) return;
    prevEvent.current = state.lastEvent;
    if (state.lastEvent.includes("çekildi")) playGameSound("cardSlide");
    else if (state.lastEvent.includes("SON KART")) playGameSound("combo");
    else playGameSound("cardPlace");
  }, [state]);

  const handleCardClick = (card: UnoCard) => {
    if (!state || !state.isMyTurn) return;
    if (!canPlayCard(card, state.topCard, state.activeColor, state.pendingDraw)) return;
    if (card.color === "wild") {
      playGameSound("click");
      setPendingWildId(card.id);
      return;
    }
    game.dispatch({ type: "play", cardId: card.id });
  };

  const chooseWildColor = (color: CardColor) => {
    if (pendingWildId === null) return;
    playGameSound("cardPlace");
    game.dispatch({ type: "play", cardId: pendingWildId, chosenColor: color });
    setPendingWildId(null);
  };

  const activeHex = state ? CARD_COLOR_HEX[state.activeColor] : "#0a84ff";
  const enemyVis = Math.min(11, state?.enemyCount ?? 0);

  return (
    <GameFrame
      def={def}
      connected={session.connected}
      difficulty={session.difficulty}
      onDifficultyChange={session.onDifficultyChange}
      onExit={session.onExit}
      onRestart={() => {
        setPendingWildId(null);
        game.restart();
      }}
      result={game.result}
      myRematch={game.myRematch}
      friendRematch={game.friendRematch}
      onRematch={game.requestRematch}
      floatingNotice={state?.lastEvent}
      scoreSlot={
        state && (
          <div className="flex items-center gap-1.5">
            <ScorePill
              name={session.myName}
              score={`${state.myHand.length}`}
              active={state.isMyTurn}
              accent="#0a84ff"
            />
            <ScorePill
              name={session.connected ? session.friendName : "Yapay Zeka"}
              score={`${state.enemyCount}`}
              active={!state.isMyTurn && !state.winner}
              accent="#ff9f0a"
              isAi={!session.connected}
            />
          </div>
        )
      }
      statusSlot={
        state && (
          <span className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface-2 px-2.5 text-xs font-medium text-fg">
            <span className="size-2.5 rounded-full" style={{ backgroundColor: activeHex }} />
            {CARD_COLOR_LABEL[state.activeColor]}
            {state.pendingDraw > 0 && <strong className="text-danger">+{state.pendingDraw}</strong>}
          </span>
        )
      }
    >
      {!state ? (
        <div className="flex items-center gap-2 text-sm text-muted">
          <Spinner className="size-4 animate-spin" /> Desteler dağıtılıyor…
        </div>
      ) : (
        <div className="flex size-full max-w-4xl flex-col items-center justify-between py-2">
          {/* Opponent's Held Hand (top inverted arc fan) */}
          <div className="relative flex h-20 items-start justify-center">
            {Array.from({ length: enemyVis }).map((_, i) => {
              const mid = (enemyVis - 1) / 2;
              const offset = i - mid;
              const angle = -offset * 4.2;
              const dropY = Math.abs(offset) * 1.8;
              return (
                <motion.div
                  key={i}
                  layout
                  initial={{ y: -24, opacity: 0 }}
                  animate={{ y: dropY, opacity: 1, rotate: angle }}
                  transition={{ type: "spring", stiffness: 260, damping: 24 }}
                  className="-ml-5 h-17 w-12 first:ml-0 rounded-[6px] border border-white/14 bg-surface-2 shadow-md"
                  style={{
                    backgroundImage:
                      "radial-gradient(circle at 50% 50%, rgba(255,255,255,0.06) 0%, transparent 65%)",
                  }}
                />
              );
            })}
            {state.enemyCount > enemyVis && (
              <span className="mt-5 ml-3 text-xs text-muted">+{state.enemyCount - enemyVis}</span>
            )}
          </div>

          {/* Center Table: Draw Stack + Stacked Discard Pile */}
          <div className="relative flex items-center gap-10">
            {/* Draw Deck with 3D stacked card layers underneath */}
            <div className="relative">
              <div aria-hidden className="absolute top-1.5 left-1.5 h-36 w-25 rounded-[8px] border border-white/8 bg-surface" />
              <div aria-hidden className="absolute top-0.5 left-0.5 h-36 w-25 rounded-[8px] border border-white/10 bg-surface-2" />
              <motion.button
                type="button"
                disabled={!state.isMyTurn}
                whileHover={state.isMyTurn ? { y: -4 } : undefined}
                whileTap={state.isMyTurn ? { scale: 0.96 } : undefined}
                onClick={() => {
                  playGameSound("cardSlide");
                  game.dispatch({ type: "draw" });
                }}
                className={cn(
                  "relative flex h-36 w-25 flex-col items-center justify-center gap-1 rounded-[8px] border border-line bg-surface-2 text-center shadow-float transition-colors",
                  state.isMyTurn ? "cursor-pointer hover:border-white/30" : "cursor-default opacity-65",
                )}
              >
                <span className="text-xs font-semibold text-fg">
                  {state.pendingDraw > 0 ? `+${state.pendingDraw} Çek` : "Kart Çek"}
                </span>
                <span className="text-[11px] text-muted tabular-nums">{state.deckCount} kart</span>
              </motion.button>
            </div>

            {/* Organic Stacked Center Discard Pile */}
            <div className="relative h-36 w-25">
              <AnimatePresence initial={false}>
                {state.recentDiscard.map((card, idx) => {
                  const isTop = idx === state.recentDiscard.length - 1;
                  const rot = ((card.id * 7) % 15) - 7;
                  return (
                    <motion.div
                      key={card.id}
                      initial={{ y: 42, scale: 0.88, opacity: 0, rotate: rot * 1.5 }}
                      animate={{ y: -idx * 1.5, scale: 1, opacity: isTop ? 1 : 0.72, rotate: rot }}
                      transition={{ type: "spring", stiffness: 280, damping: 24 }}
                      className="absolute inset-0"
                    >
                      <CardSurface card={card} playable size="lg" />
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          </div>

          {/* Wild Color Picker */}
          <AnimatePresence>
            {pendingWildId !== null && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                className="material z-20 flex items-center gap-2 rounded-md px-3 py-2 shadow-float"
              >
                <span className="text-xs font-medium text-muted">Renk seç:</span>
                {(["red", "blue", "green", "amber"] as CardColor[]).map((c) => (
                  <Button key={c} variant="secondary" size="sm" onClick={() => chooseWildColor(c)}>
                    <span className="size-2.5 rounded-full" style={{ backgroundColor: CARD_COLOR_HEX[c] }} />
                    {CARD_COLOR_LABEL[c]}
                  </Button>
                ))}
                <Button variant="ghost" size="sm" onClick={() => setPendingWildId(null)}>
                  İptal
                </Button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Player's Held Hand (bottom fanned arc with soft animations) */}
          <div className="flex w-full items-end justify-center pt-4 pb-1">
            <div className="flex items-end justify-center">
              <AnimatePresence initial={false}>
                {state.myHand.map((card, i) => {
                  const total = state.myHand.length;
                  const mid = (total - 1) / 2;
                  const offset = i - mid;
                  const spreadDeg = Math.min(3.4, 24 / Math.max(1, total));
                  const angle = offset * spreadDeg;
                  const arcY = Math.abs(offset) * Math.min(3, 18 / Math.max(1, total));
                  const overlap = total > 8 ? "-ml-8" : total > 5 ? "-ml-5" : "-ml-2";
                  const playable =
                    state.isMyTurn && canPlayCard(card, state.topCard, state.activeColor, state.pendingDraw);

                  return (
                    <motion.button
                      key={card.id}
                      layout
                      type="button"
                      disabled={!playable}
                      onClick={() => handleCardClick(card)}
                      initial={{ y: -35, opacity: 0, scale: 0.86 }}
                      animate={{ y: arcY, opacity: 1, scale: 1, rotate: angle }}
                      exit={{ y: -55, opacity: 0, scale: 0.85 }}
                      whileHover={playable ? { y: arcY - 18, scale: 1.07, rotate: 0, zIndex: 30 } : undefined}
                      whileTap={playable ? { scale: 0.96 } : undefined}
                      transition={{ type: "spring", stiffness: 300, damping: 24 }}
                      className={cn(
                        "relative first:ml-0 transition-[z-index]",
                        overlap,
                        playable ? "cursor-pointer" : "cursor-default",
                      )}
                      style={{ transformOrigin: "bottom center" }}
                    >
                      <CardSurface card={card} playable={playable} />
                    </motion.button>
                  );
                })}
              </AnimatePresence>
            </div>
          </div>
        </div>
      )}
    </GameFrame>
  );
}
