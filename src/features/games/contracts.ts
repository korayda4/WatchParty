import type { ComponentType } from "react";
import type { MessageBus } from "@/core/realtime/contracts";
import type { BadgeIcon, Tint } from "@/core/ui/brand-band";
import type { RoomMessage, RoomRole } from "@/features/room/protocol";

export type RoomMode = "watch" | "games";

export type GameId =
  | "chess"
  | "pool-8ball"
  | "last-card"
  | "battleship"
  | "air-hockey"
  | "arena-soccer"
  | "tank-arena"
  | "tower-defense"
  | "bomber-arena"
  | "codenames-coop";

export type GameCategory = "1v1" | "coop-ai";
export type GameDifficulty = "easy" | "medium" | "hard";
export type GameActor = "host" | "guest" | "ai";

export type MatchOutcome = "host" | "guest" | "team" | "ai" | "draw";

export type MatchResult = {
  /** Unique per completed match so session scores never double-count. */
  matchId: string;
  outcome: MatchOutcome;
  title: string;
  subtitle: string;
  detail?: string;
};

export type SessionScores = {
  hostWins: number;
  guestWins: number;
  coopWins: number;
  aiWins: number;
};

export const EMPTY_SCORES: SessionScores = {
  hostWins: 0,
  guestWins: 0,
  coopWins: 0,
  aiWins: 0,
};

export const DIFFICULTY_LABEL: Record<GameDifficulty, string> = {
  easy: "Kolay",
  medium: "Orta",
  hard: "Zor",
};

export type GameSessionProps = {
  bus: MessageBus<RoomMessage>;
  role: RoomRole;
  connected: boolean;
  myName: string;
  friendName: string;
  difficulty: GameDifficulty;
  onDifficultyChange: (d: GameDifficulty) => void;
  onExit: () => void;
  onResult: (result: MatchResult) => void;
  latencyMs: number | null;
};

export type GameDefinition = {
  id: GameId;
  title: string;
  tagline: string;
  description: string;
  category: GameCategory;
  duration: string;
  isRealtime?: boolean;
  supportsDifficulty: boolean;
  /** Bespoke cover artwork stored in /public/games/<id>.png */
  coverImage: string;
  tint: Tint;
  icon: BadgeIcon;
  rules: string[];
  Component: ComponentType<GameSessionProps>;
};

export type TurnContext = {
  connected: boolean;
  difficulty: GameDifficulty;
  matchSeq: number;
};

/**
 * Pure, deterministic state machine contract for turn-based & hybrid games.
 */
export interface TurnGameEngine<TState, TAction, TView = TState> {
  createInitial: (ctx: TurnContext) => TState;
  reduce: (state: TState, action: TAction, actor: GameActor, ctx: TurnContext) => TState;
  getAiAction?: (state: TState, ctx: TurnContext) => TAction | null;
  aiDelayMs?: (state: TState, ctx: TurnContext) => number;
  getScheduledAction?: (
    state: TState,
    ctx: TurnContext,
  ) => { delayMs: number; action: TAction; actor?: GameActor } | null;
  projectForGuest?: (state: TState) => TView;
  projectForHost?: (state: TState) => TView;
  getResult?: (state: TView, names: { hostName: string; guestName: string; connected: boolean }) => MatchResult | null;
}

export function isGameId(v: unknown): v is GameId {
  return (
    v === "chess" ||
    v === "pool-8ball" ||
    v === "last-card" ||
    v === "battleship" ||
    v === "air-hockey" ||
    v === "arena-soccer" ||
    v === "tank-arena" ||
    v === "tower-defense" ||
    v === "bomber-arena" ||
    v === "codenames-coop"
  );
}

export function isDifficulty(v: unknown): v is GameDifficulty {
  return v === "easy" || v === "medium" || v === "hard";
}
