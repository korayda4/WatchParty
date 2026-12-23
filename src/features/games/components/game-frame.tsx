"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/core/lib/cn";
import { Avatar } from "@/core/ui/avatar";
import { Button } from "@/core/ui/button";
import { Dialog } from "@/core/ui/dialog";
import {
  ArrowLeft,
  Check,
  Confetti,
  Question,
  Restart,
  Robot,
  SpeakerHigh,
  SpeakerOff,
  Spinner,
  Trophy,
  Users,
} from "@/core/ui/icons";
import {
  DIFFICULTY_LABEL,
  type GameDefinition,
  type GameDifficulty,
  type MatchResult,
} from "../contracts";
import { setGameSoundMuted, useGameSoundMuted } from "../sound";

const DIFFICULTIES: GameDifficulty[] = ["easy", "medium", "hard"];

/**
 * Modern iOS + GitHub minimalist GameFrame embedded directly inside WatchParty's stage.
 * Uses the exact same `<Button variant="secondary">` language as the bottom ControlBar
 * and keeps the watch-screen `<Ambient />` background completely unified (no separate backdrop).
 */
export function GameFrame({
  def,
  connected,
  difficulty,
  onDifficultyChange,
  onExit,
  onRestart,
  statusSlot,
  scoreSlot,
  floatingNotice,
  result,
  myRematch,
  friendRematch,
  onRematch,
  paused,
  pausedLabel,
  children,
}: {
  def: GameDefinition;
  connected: boolean;
  difficulty: GameDifficulty;
  onDifficultyChange: (d: GameDifficulty) => void;
  onExit: () => void;
  onRestart: () => void;
  statusSlot?: ReactNode;
  scoreSlot?: ReactNode;
  /** Optional transient iOS pill notification floating gently over the top of the playfield. */
  floatingNotice?: string | null;
  result?: MatchResult | null;
  myRematch?: boolean;
  friendRematch?: boolean;
  onRematch?: () => void;
  paused?: boolean;
  pausedLabel?: string;
  children: ReactNode;
}) {
  const muted = useGameSoundMuted();
  const [rulesOpen, setRulesOpen] = useState(false);
  const still = useReducedMotion();

  const [visibleNotice, setVisibleNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!floatingNotice) return;
    const show = setTimeout(() => setVisibleNotice(floatingNotice), 0);
    const hide = setTimeout(() => setVisibleNotice(null), 2400);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, [floatingNotice]);

  const showDifficulty = def.supportsDifficulty && (def.category === "coop-ai" || !connected);

  return (
    <div className="relative flex size-full flex-col overflow-hidden bg-transparent">
      {/* Clean Top Bar using exact WatchParty ControlBar Button language */}
      <div className="relative z-10 flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line-soft px-3 py-2">
        {/* Left: Back + Title */}
        <div className="flex min-w-0 items-center gap-2">
          <Button variant="secondary" size="sm" onClick={onExit}>
            <ArrowLeft weight="bold" />
            <span className="hidden sm:inline">Oyunlar</span>
          </Button>
          <span className="h-4 w-px bg-line-soft" aria-hidden />
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-[13px] font-semibold tracking-tight text-fg">{def.title}</h2>
            <span className="hidden text-[11px] text-subtle sm:inline">
              {def.category === "coop-ai" ? "2vAI" : connected ? "1v1" : "1vAI"}
            </span>
          </div>
        </div>

        {/* Center: Clean unified scoreboard + optional action */}
        {(scoreSlot || statusSlot) && (
          <div className="order-3 flex w-full flex-wrap items-center justify-center gap-2 sm:order-2 sm:w-auto">
            {scoreSlot}
            {statusSlot}
          </div>
        )}

        {/* Right: Exact WatchParty-style segmented difficulty + icon buttons */}
        <div className="order-2 flex items-center gap-1.5 sm:order-3">
          {showDifficulty && (
            <div className="hidden items-center gap-0.5 rounded-md border border-line bg-surface-2 p-0.5 md:inline-flex">
              {DIFFICULTIES.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onDifficultyChange(d)}
                  className={cn(
                    "h-7 cursor-pointer rounded-[4px] px-2 text-xs font-medium transition-colors",
                    difficulty === d
                      ? "bg-surface-3 text-fg"
                      : "text-muted hover:text-fg",
                  )}
                >
                  {DIFFICULTY_LABEL[d]}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <Button
              variant="secondary"
              size="icon"
              onClick={() => setGameSoundMuted(!muted)}
              title={muted ? "Sesleri aç" : "Sesleri kapat"}
              aria-label={muted ? "Sesleri aç" : "Sesleri kapat"}
            >
              {muted ? <SpeakerOff /> : <SpeakerHigh />}
            </Button>
            <Button
              variant="secondary"
              size="icon"
              onClick={() => setRulesOpen(true)}
              title="Nasıl oynanır?"
              aria-label="Nasıl oynanır?"
            >
              <Question weight="bold" />
            </Button>
            <Button
              variant="secondary"
              size="icon"
              onClick={onRestart}
              title="Yeniden başlat"
              aria-label="Yeniden başlat"
            >
              <Restart />
            </Button>
          </div>
        </div>
      </div>

      {/* Main Play Stage (embedded directly into WatchParty's Ambient backdrop) */}
      <div className="relative z-0 flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden p-3 sm:p-4">
        {/* Auto-fading iOS Floating Notice Pill */}
        <AnimatePresence>
          {visibleNotice && !result && (
            <motion.div
              key={visibleNotice}
              initial={{ opacity: 0, y: -10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.97 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="material pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2 rounded-full px-3.5 py-1.5 text-xs font-medium text-fg shadow-float"
            >
              {visibleNotice}
            </motion.div>
          )}
        </AnimatePresence>

        {children}
      </div>

      {/* Disconnect Pause Overlay */}
      <AnimatePresence>
        {paused && !result && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-20 flex items-center justify-center bg-black/65 backdrop-blur-md"
          >
            <div className="material flex max-w-xs flex-col items-center gap-3 rounded-xl px-6 py-5 text-center shadow-float">
              <Spinner className="size-5 animate-spin text-muted" />
              <p className="text-sm font-semibold text-fg">{pausedLabel ?? "Arkadaşın yeniden bağlanıyor…"}</p>
              <p className="text-xs text-muted">Oyun duraklatıldı. Bağlantı döndüğünde kaldığınız yerden devam edecek.</p>
              <Button variant="secondary" size="sm" onClick={onRestart}>
                Tek başına yeniden başlat
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Match Result Sheet */}
      <AnimatePresence>
        {result && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-20 flex items-center justify-center bg-black/65 p-4 backdrop-blur-md"
          >
            <motion.div
              initial={still ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={still ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 6 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="relative flex w-full max-w-sm flex-col items-center gap-3 overflow-hidden rounded-xl border border-white/12 bg-surface p-6 text-center shadow-float"
            >
              <span className="relative flex size-11 items-center justify-center rounded-md border border-line bg-surface-2 text-fg [&_svg]:size-5">
                {result.outcome === "ai" ? (
                  <Robot weight="fill" className="text-danger" />
                ) : result.outcome === "draw" ? (
                  <Confetti weight="fill" className="text-muted" />
                ) : (
                  <Trophy weight="fill" className="text-warning" />
                )}
              </span>

              <div className="relative">
                <h3 className="text-base font-semibold text-fg">{result.title}</h3>
                <p className="mt-0.5 text-[13px] text-muted">{result.subtitle}</p>
                {result.detail && <p className="mt-1 text-xs text-subtle">{result.detail}</p>}
              </div>

              {connected && (myRematch || friendRematch) && (
                <div className="relative flex items-center gap-1.5 rounded-md border border-line bg-surface-2 px-3 py-1.5 text-xs text-fg">
                  <Check weight="bold" className="size-3.5 text-success" />
                  {myRematch && !friendRematch ? "Arkadaşın bekleniyor…" : "Arkadaşın rövanşa hazır!"}
                </div>
              )}

              <div className="relative mt-1 flex w-full gap-2">
                <Button variant="secondary" size="md" onClick={onExit} className="flex-1">
                  Oyunlara dön
                </Button>
                <Button
                  variant={myRematch ? "tinted" : "primary"}
                  size="md"
                  onClick={onRematch ?? onRestart}
                  className="flex-1"
                >
                  <Restart />
                  {connected ? (myRematch ? "Hazırsın" : "Tekrar oyna") : "Tekrar oyna"}
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Rules Dialog */}
      <Dialog
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        title={def.title}
        description={def.tagline}
        icon={def.icon}
        tint={def.tint}
        className="max-w-md"
      >
        <div className="space-y-3 overflow-y-auto px-4 pb-4">
          <p className="text-[13px] text-muted">{def.description}</p>
          <div className="rounded-md border border-line bg-surface-2/70 p-3">
            <p className="mb-2 text-[11px] font-semibold tracking-wide text-muted uppercase">Kurallar & Kontroller</p>
            <ul className="space-y-1.5 text-[13px] text-fg/85">
              {def.rules.map((rule, idx) => (
                <li key={idx} className="flex gap-2">
                  <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-sm bg-surface-3 text-[11px] font-semibold text-muted">
                    {idx + 1}
                  </span>
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </div>
          {showDifficulty && (
            <div className="flex items-center justify-between gap-2 rounded-md border border-line bg-surface-2/70 p-2.5 md:hidden">
              <span className="text-xs font-medium text-muted">AI Zorluğu</span>
              <div className="inline-flex items-center rounded-md border border-line bg-surface p-0.5">
                {DIFFICULTIES.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => onDifficultyChange(d)}
                    className={cn(
                      "h-6 cursor-pointer rounded-[4px] px-2 text-[11px] font-medium",
                      difficulty === d ? "bg-surface-3 text-fg" : "text-muted",
                    )}
                  >
                    {DIFFICULTY_LABEL[d]}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="flex justify-end">
            <Button variant="primary" size="md" onClick={() => setRulesOpen(false)}>
              Tamam
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

/** Crisp WatchParty-native inline player chip matching GitHub-dimmed + iOS surfaces. */
export function ScorePill({
  name,
  score,
  active,
  accent,
  isAi,
  isTeam,
}: {
  name: string;
  score: string | number;
  active?: boolean;
  accent?: string;
  isAi?: boolean;
  isTeam?: boolean;
}) {
  return (
    <div
      className={cn(
        "inline-flex h-8 items-center gap-2 rounded-md border px-2.5 text-[13px] transition-colors",
        active
          ? "border-fg/25 bg-surface-3 text-fg"
          : "border-line bg-surface-2 text-muted",
      )}
    >
      {active && accent && <span className="size-1.5 rounded-full" style={{ backgroundColor: accent }} />}
      {isAi ? (
        <Robot weight="fill" className="size-3.5 text-muted" />
      ) : isTeam ? (
        <Users weight="fill" className="size-3.5 text-accent" />
      ) : (
        <Avatar name={name} size="sm" className="size-4.5 text-[9px]" />
      )}
      <span className="max-w-22 truncate font-medium">{name}</span>
      <span className="font-semibold text-fg tabular-nums">{score}</span>
    </div>
  );
}
