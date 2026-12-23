"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useState } from "react";
import { cn } from "@/core/lib/cn";
import { Avatar } from "@/core/ui/avatar";
import { Clock, Robot, Trophy, Users } from "@/core/ui/icons";
import type { RoomRole } from "@/features/room/protocol";
import {
  DIFFICULTY_LABEL,
  type GameCategory,
  type GameDefinition,
  type GameDifficulty,
  type GameId,
  type SessionScores,
} from "../contracts";
import { playGameSound } from "../sound";

type Filter = "all" | GameCategory;
const DIFFICULTIES: GameDifficulty[] = ["easy", "medium", "hard"];

/**
 * Non-scrolling 5×2 Arcade Hub embedded seamlessly on top of the watch stage's `<Ambient />`.
 */
export function GameHub({
  games,
  role,
  connected,
  myName,
  friendName,
  difficulty,
  scores,
  onDifficultyChange,
  onSelectGame,
}: {
  games: GameDefinition[];
  role: RoomRole;
  connected: boolean;
  myName: string;
  friendName: string;
  difficulty: GameDifficulty;
  scores: SessionScores;
  onDifficultyChange: (d: GameDifficulty) => void;
  onSelectGame: (id: GameId) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const still = useReducedMotion();

  const hostName = role === "host" ? myName : friendName;
  const guestName = role === "host" ? (connected ? friendName : "AI") : myName;

  const filtered = filter === "all" ? games : games.filter((g) => g.category === filter);
  const totalMatches = scores.hostWins + scores.guestWins + scores.coopWins + scores.aiWins;

  return (
    <div className="flex size-full flex-col gap-3 overflow-hidden p-3 sm:p-4">
      {/* Compact GitHub/iOS Toolbar embedded over watch backdrop */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-[14px] font-semibold tracking-tight text-fg">
              {connected ? `${friendName} ile Oyunlar` : "Oyunlar"}
            </h1>
            <p className="hidden truncate text-[11px] text-muted sm:block">
              {connected
                ? "Seçtiğin oyun ikinizde anında açılır"
                : "Arkadaşın gelene kadar yapay zekaya karşı oyna"}
            </p>
          </div>

          {totalMatches > 0 && (
            <div className="hidden items-center gap-2 rounded-md border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] tabular-nums lg:inline-flex">
              <Trophy weight="fill" className="size-3.5 text-warning" />
              <span className="inline-flex items-center gap-1 text-fg">
                <Avatar name={hostName} size="sm" className="size-3.5 text-[8px]" />
                <strong>{scores.hostWins}</strong>
                <span className="text-subtle">–</span>
                <strong>{scores.guestWins}</strong>
                {connected ? (
                  <Avatar name={guestName} size="sm" className="size-3.5 text-[8px]" />
                ) : (
                  <Robot weight="fill" className="size-3 text-muted" />
                )}
              </span>
              <span className="h-3 w-px bg-white/10" aria-hidden />
              <span className="inline-flex items-center gap-1 text-muted">
                <Users weight="fill" className="size-3 text-accent" />
                <strong className="text-fg">{scores.coopWins}</strong>–<strong className="text-fg">{scores.aiWins}</strong>
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Category Filter */}
          <div className="inline-flex items-center rounded-md border border-white/[0.08] bg-white/[0.03] p-0.5">
            {(
              [
                { id: "all", label: `Tümü (${games.length})` },
                { id: "1v1", label: "1v1" },
                { id: "coop-ai", label: "Takımlı AI" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  playGameSound("click");
                  setFilter(tab.id);
                }}
                className={cn(
                  "h-6 cursor-pointer rounded-[4px] px-2 text-[11px] font-medium transition-colors",
                  filter === tab.id ? "bg-white/12 text-fg" : "text-muted hover:text-fg",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* AI Difficulty */}
          <div className="inline-flex items-center rounded-md border border-white/[0.08] bg-white/[0.03] p-0.5">
            {DIFFICULTIES.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  playGameSound("click");
                  onDifficultyChange(d);
                }}
                className={cn(
                  "h-6 cursor-pointer rounded-[4px] px-2 text-[11px] font-medium transition-colors",
                  difficulty === d ? "bg-white/12 text-fg" : "text-muted hover:text-fg",
                )}
              >
                {DIFFICULTY_LABEL[d]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Zero-scroll Grid filling available stage height cleanly */}
      <div
        className={cn(
          "grid min-h-0 flex-1 gap-2.5",
          filter === "all"
            ? "grid-cols-2 grid-rows-5 sm:grid-cols-5 sm:grid-rows-2"
            : "grid-cols-2 grid-rows-3 sm:grid-cols-5 sm:grid-rows-1",
        )}
      >
        {filtered.map((game, i) => {
          const Icon = game.icon;
          return (
            <motion.button
              key={game.id}
              type="button"
              onClick={() => {
                playGameSound("click");
                onSelectGame(game.id);
              }}
              initial={still ? false : { opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: i * 0.02, duration: 0.18 }}
              className={cn(
                "group relative flex min-h-0 flex-col justify-between overflow-hidden rounded-lg border border-white/[0.09] bg-white/[0.02] p-3 text-left transition-[border-color,transform] duration-200 hover:border-white/25 active:scale-[0.985] cursor-pointer",
                filter !== "all" && "sm:my-auto sm:h-[62%] sm:max-h-72",
              )}
            >
              {/* Game artwork seamlessly faded via smooth vertical dark gradient */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={game.coverImage}
                alt=""
                draggable={false}
                className="pointer-events-none absolute inset-0 size-full object-cover opacity-85 transition-transform duration-500 ease-out group-hover:scale-[1.05] group-hover:opacity-95"
              />
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    "linear-gradient(180deg, rgba(10,12,16,0.22) 0%, rgba(10,12,16,0.48) 48%, rgba(10,12,16,0.94) 100%)",
                }}
              />

              {/* Top quiet badge */}
              <div className="relative z-10 flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1 rounded border border-white/10 bg-black/45 px-1.5 py-0.5 text-[10px] font-medium text-white/85 backdrop-blur-md">
                  <Icon weight="fill" className="size-3 text-white/80" />
                  {game.category === "coop-ai" ? "2vAI" : "1v1"}
                </span>
                <span className="hidden items-center gap-0.5 rounded bg-black/40 px-1.5 py-0.5 text-[10px] text-white/65 backdrop-blur-md xl:inline-flex">
                  <Clock className="size-2.5" /> {game.duration}
                </span>
              </div>

              {/* Bottom crisp title & 1-line tagline */}
              <div className="relative z-10 min-w-0">
                <h3 className="truncate text-[13px] font-semibold tracking-tight text-white sm:text-sm">
                  {game.title}
                </h3>
                <p className="mt-0.5 line-clamp-1 text-[11px] text-white/65">{game.tagline}</p>
              </div>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}
