"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLatest } from "@/core/hooks/use-latest";
import type { MessageBus } from "@/core/realtime/contracts";
import type { RoomMessage, RoomRole } from "@/features/room/protocol";
import {
  EMPTY_SCORES,
  isDifficulty,
  isGameId,
  type GameDifficulty,
  type GameId,
  type MatchResult,
  type RoomMode,
  type SessionScores,
} from "./contracts";

function sanitizeScores(raw: unknown): SessionScores | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  return {
    hostWins: n(r.hostWins),
    guestWins: n(r.guestWins),
    coopWins: n(r.coopWins),
    aiWins: n(r.aiWins),
  };
}

/**
 * Coordinates the room's mode ("watch" | "games"), active game selection,
 * difficulty setting, and cumulative session scoreboard across both peers.
 * Host active switches & game launches always propagate immediately to the guest.
 */
export function useGameRoom(
  bus: MessageBus<RoomMessage>,
  opts: {
    connected: boolean;
    role: RoomRole;
    myName: string;
    onModeNotice?: (mode: RoomMode, by?: string) => void;
    onEnterGames?: () => void;
  },
) {
  const { connected, role, myName } = opts;
  const isHost = role === "host";
  const onModeNotice = useLatest(opts.onModeNotice);
  const onEnterGames = useLatest(opts.onEnterGames);

  const [mode, setModeState] = useState<RoomMode>("watch");
  const modeRef = useRef<{ mode: RoomMode; rev: number }>({ mode: "watch", rev: 0 });

  const [activeGame, setActiveGameState] = useState<GameId | null>(null);
  const [difficulty, setDifficultyState] = useState<GameDifficulty>("medium");
  const selectRef = useRef<{ gameId: GameId | null; difficulty: GameDifficulty; rev: number }>({
    gameId: null,
    difficulty: "medium",
    rev: 0,
  });

  const [scores, setScoresState] = useState<SessionScores>(EMPTY_SCORES);
  const scoresRef = useRef<{ scores: SessionScores; rev: number }>({ scores: EMPTY_SCORES, rev: 0 });
  const countedMatches = useRef(new Set<string>());

  const adoptMode = useCallback(
    (next: RoomMode, rev: number, notifyBy?: string) => {
      const prev = modeRef.current.mode;
      modeRef.current = { mode: next, rev: Math.max(modeRef.current.rev, rev) };
      setModeState(next);
      if (prev !== next) {
        if (next === "games") onEnterGames.current?.();
        if (notifyBy) onModeNotice.current?.(next, notifyBy);
      }
    },
    [onEnterGames, onModeNotice],
  );

  const setMode = useCallback(
    (next: RoomMode) => {
      if (modeRef.current.mode === next) return;
      const rev = modeRef.current.rev + 1;
      adoptMode(next, rev);
      bus.send({ t: "room-mode", mode: next, rev, host: isHost, by: myName });
      // When switching to games while an active game is already open on host, ensure guest receives it too.
      if (next === "games" && selectRef.current.gameId) {
        const sRev = selectRef.current.rev + 1;
        selectRef.current.rev = sRev;
        bus.send({
          t: "game-select",
          gameId: selectRef.current.gameId,
          difficulty: selectRef.current.difficulty,
          rev: sRev,
          host: isHost,
        });
      }
    },
    [adoptMode, bus, isHost, myName],
  );

  const selectGame = useCallback(
    (gameId: GameId | null, nextDifficulty?: GameDifficulty) => {
      const diff = nextDifficulty ?? selectRef.current.difficulty;
      const rev = selectRef.current.rev + 1;
      selectRef.current = { gameId, difficulty: diff, rev };
      setActiveGameState(gameId);
      setDifficultyState(diff);
      if (gameId && modeRef.current.mode !== "games") {
        const modeRev = modeRef.current.rev + 1;
        adoptMode("games", modeRev);
        bus.send({ t: "room-mode", mode: "games", rev: modeRev, host: isHost, by: myName });
      }
      bus.send({ t: "game-select", gameId, difficulty: diff, rev, host: isHost });
    },
    [adoptMode, bus, isHost, myName],
  );

  const setDifficulty = useCallback(
    (nextDifficulty: GameDifficulty) => {
      const rev = selectRef.current.rev + 1;
      const gameId = selectRef.current.gameId;
      selectRef.current = { gameId, difficulty: nextDifficulty, rev };
      setDifficultyState(nextDifficulty);
      bus.send({ t: "game-select", gameId, difficulty: nextDifficulty, rev, host: isHost });
    },
    [bus, isHost],
  );

  const recordResult = useCallback(
    (result: MatchResult) => {
      if (!isHost) return;
      if (countedMatches.current.has(result.matchId)) return;
      countedMatches.current.add(result.matchId);
      const cur = scoresRef.current.scores;
      const next: SessionScores = { ...cur };
      if (result.outcome === "host") next.hostWins += 1;
      else if (result.outcome === "guest") next.guestWins += 1;
      else if (result.outcome === "team") next.coopWins += 1;
      else if (result.outcome === "ai") next.aiWins += 1;
      else return;
      const rev = scoresRef.current.rev + 1;
      scoresRef.current = { scores: next, rev };
      setScoresState(next);
      bus.send({ t: "game-scores", scores: next, rev, host: true });
    },
    [bus, isHost],
  );

  // Incoming room-mode, game-select, game-scores messages
  useEffect(() => {
    const offs = [
      bus.on("room-mode", (m) => {
        const next: RoomMode = m.mode === "games" ? "games" : "watch";
        const rev = Number(m.rev) || 0;
        const mine = modeRef.current.rev;
        // Live actions (not reconnect sync) or host authority always apply immediately.
        const forceApply = !m.sync && (m.host || rev >= mine);
        if (!forceApply) {
          if (m.host && !isHost) {
            // On reconnect sync, host's active mode takes precedence if host has moved off default
            if (rev < mine && next === "watch") return;
          } else if (rev < mine || (rev === mine && !m.host)) {
            return;
          }
        }
        adoptMode(next, Math.max(rev, mine), m.sync ? undefined : m.by);
      }),
      bus.on("game-select", (m) => {
        const rev = Number(m.rev) || 0;
        const mine = selectRef.current.rev;
        const forceApply = !m.sync && (m.host || rev >= mine);
        if (!forceApply) {
          if (m.host && !isHost) {
            if (rev < mine && m.gameId === null) return;
          } else if (rev < mine || (rev === mine && !m.host)) {
            return;
          }
        }
        const gameId = m.gameId === null ? null : isGameId(m.gameId) ? m.gameId : selectRef.current.gameId;
        const diff = isDifficulty(m.difficulty) ? m.difficulty : selectRef.current.difficulty;
        selectRef.current = { gameId, difficulty: diff, rev: Math.max(rev, mine) };
        setActiveGameState(gameId);
        setDifficultyState(diff);
        // Opening a game always guarantees both peers are in Games mode immediately!
        if (gameId && modeRef.current.mode !== "games") {
          adoptMode("games", modeRef.current.rev + 1);
        }
      }),
      bus.on("game-scores", (m) => {
        const parsed = sanitizeScores(m.scores);
        if (!parsed) return;
        const rev = Number(m.rev) || 0;
        const mine = scoresRef.current.rev;
        if (rev < mine || (rev === mine && !m.host)) return;
        scoresRef.current = { scores: parsed, rev };
        setScoresState(parsed);
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [bus, adoptMode, isHost]);

  // On (re)connect, share current mode, selected game, and scoreboard.
  useEffect(() => {
    if (!connected) return;
    bus.send({ t: "room-mode", mode: modeRef.current.mode, rev: modeRef.current.rev, host: isHost, sync: true });
    bus.send({
      t: "game-select",
      gameId: selectRef.current.gameId,
      difficulty: selectRef.current.difficulty,
      rev: selectRef.current.rev,
      host: isHost,
      sync: true,
    });
    bus.send({ t: "game-scores", scores: scoresRef.current.scores, rev: scoresRef.current.rev, host: isHost });
  }, [bus, connected, isHost]);

  return {
    mode,
    setMode,
    activeGame,
    selectGame,
    difficulty,
    setDifficulty,
    scores,
    recordResult,
  };
}

export type GameRoom = ReturnType<typeof useGameRoom>;
