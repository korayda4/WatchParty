"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLatest } from "@/core/hooks/use-latest";
import type {
  GameActor,
  GameId,
  GameSessionProps,
  MatchResult,
  TurnContext,
  TurnGameEngine,
} from "./contracts";
import { playGameSound } from "./sound";

export type TurnGameHook<TView, TAction> = {
  state: TView | null;
  dispatch: (action: TAction) => void;
  restart: () => void;
  result: MatchResult | null;
  myRematch: boolean;
  friendRematch: boolean;
  requestRematch: () => void;
  /** Names normalized for host/guest slots. */
  hostName: string;
  guestName: string;
};

/**
 * Reusable Host-Authoritative turn/hybrid game runner.
 * Eliminates duplicated P2P sync, rematch handshake, AI turn scheduling,
 * and secret-state projection across all 7 turn-based games.
 */
export function useTurnGame<TState, TAction, TView = TState>(
  gameId: GameId,
  engine: TurnGameEngine<TState, TAction, TView>,
  session: GameSessionProps,
): TurnGameHook<TView, TAction> {
  const { bus, role, connected, myName, friendName, difficulty, onResult } = session;
  const isHost = role === "host";
  const hostName = isHost ? myName : friendName;
  const guestName = isHost ? (connected ? friendName : "Yapay Zeka") : myName;

  const engineRef = useLatest(engine);
  const onResultRef = useLatest(onResult);
  const connectedRef = useLatest(connected);
  const difficultyRef = useLatest(difficulty);

  const matchSeqRef = useRef(1);
  const seqRef = useRef(1);

  const projectGuest = useCallback(
    (s: TState): TView => (engineRef.current.projectForGuest ? engineRef.current.projectForGuest(s) : (s as unknown as TView)),
    [engineRef],
  );

  // Canonical state on Host; null on Guest until first snapshot arrives.
  const [hostState, setHostState] = useState<TState | null>(() =>
    isHost
      ? engine.createInitial({ connected, difficulty, matchSeq: 1 })
      : null,
  );
  const hostStateRef = useRef<TState | null>(hostState);

  const [guestView, setGuestView] = useState<TView | null>(null);
  const guestSeqRef = useRef(0);

  const [myRematch, setMyRematch] = useState(false);
  const [friendRematch, setFriendRematch] = useState(false);
  const myRematchRef = useRef(false);
  const friendRematchRef = useRef(false);

  const broadcast = useCallback(
    (next: TState) => {
      seqRef.current += 1;
      bus.send({
        t: "game-state",
        gameId,
        seq: seqRef.current,
        state: projectGuest(next),
      });
    },
    [bus, gameId, projectGuest],
  );

  const commitHostState = useCallback(
    (next: TState) => {
      hostStateRef.current = next;
      setHostState(next);
      broadcast(next);
    },
    [broadcast],
  );

  const resetHostGame = useCallback(() => {
    matchSeqRef.current += 1;
    const ctx: TurnContext = {
      connected: connectedRef.current,
      difficulty: difficultyRef.current,
      matchSeq: matchSeqRef.current,
    };
    const next = engineRef.current.createInitial(ctx);
    myRematchRef.current = false;
    friendRematchRef.current = false;
    setMyRematch(false);
    setFriendRematch(false);
    commitHostState(next);
  }, [commitHostState, connectedRef, difficultyRef, engineRef]);

  const applyHostAction = useCallback(
    (action: TAction, actor: GameActor) => {
      const current = hostStateRef.current;
      if (!current) return;
      const ctx: TurnContext = {
        connected: connectedRef.current,
        difficulty: difficultyRef.current,
        matchSeq: matchSeqRef.current,
      };
      const next = engineRef.current.reduce(current, action, actor, ctx);
      if (next === current) return;
      commitHostState(next);
    },
    [commitHostState, connectedRef, difficultyRef, engineRef],
  );

  // Sync current state when peer connects/reconnects or requests it
  useEffect(() => {
    if (!connected) return;
    if (isHost && hostStateRef.current) {
      broadcast(hostStateRef.current);
    } else if (!isHost) {
      // Ask host to resend latest snapshot by sending a lightweight noop rematch state
      bus.send({ t: "game-action", gameId, action: { __sync: true } });
    }
  }, [broadcast, bus, connected, gameId, isHost]);

  // Listen to incoming messages
  useEffect(() => {
    const offs = [
      bus.on("game-state", (m) => {
        if (isHost || m.gameId !== gameId) return;
        const seq = Number(m.seq) || 0;
        if (seq < guestSeqRef.current) return;
        guestSeqRef.current = seq;
        setGuestView(m.state as TView);
        myRematchRef.current = false;
        friendRematchRef.current = false;
        setMyRematch(false);
        setFriendRematch(false);
      }),
      bus.on("game-action", (m) => {
        if (!isHost || m.gameId !== gameId) return;
        const raw = m.action as Record<string, unknown> | null;
        if (raw && raw.__sync) {
          if (hostStateRef.current) broadcast(hostStateRef.current);
          return;
        }
        if (raw && raw.__restart) {
          resetHostGame();
          return;
        }
        applyHostAction(m.action as TAction, "guest");
      }),
      bus.on("game-rematch", (m) => {
        if (m.gameId !== gameId) return;
        friendRematchRef.current = !!m.ready;
        setFriendRematch(!!m.ready);
        if (isHost && m.ready && myRematchRef.current) {
          resetHostGame();
        }
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [applyHostAction, broadcast, bus, gameId, isHost, resetHostGame]);

  // Host-driven timers & AI turns
  useEffect(() => {
    if (!isHost || !hostState) return;
    const ctx: TurnContext = {
      connected,
      difficulty,
      matchSeq: matchSeqRef.current,
    };

    const scheduled = engineRef.current.getScheduledAction?.(hostState, ctx);
    if (scheduled) {
      const id = setTimeout(() => {
        applyHostAction(scheduled.action, scheduled.actor ?? "ai");
      }, Math.max(0, scheduled.delayMs));
      return () => clearTimeout(id);
    }

    const aiAction = engineRef.current.getAiAction?.(hostState, ctx) ?? null;
    if (aiAction) {
      const delay = engineRef.current.aiDelayMs?.(hostState, ctx) ?? 560;
      const id = setTimeout(() => {
        applyHostAction(aiAction, "ai");
      }, Math.max(120, delay));
      return () => clearTimeout(id);
    }
  }, [applyHostAction, connected, difficulty, engineRef, hostState, isHost]);

  const viewState = useMemo<TView | null>(() => {
    if (isHost) {
      if (!hostState) return null;
      return engine.projectForHost ? engine.projectForHost(hostState) : (hostState as unknown as TView);
    }
    return guestView;
  }, [engine, guestView, hostState, isHost]);

  const result = useMemo<MatchResult | null>(() => {
    if (!viewState || !engine.getResult) return null;
    return engine.getResult(viewState, { hostName, guestName, connected });
  }, [connected, engine, guestName, hostName, viewState]);

  // Notify session scoreboard + play end sound once per matchId
  const reportedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!result) return;
    if (reportedRef.current === result.matchId) return;
    reportedRef.current = result.matchId;
    onResultRef.current(result);
    const iWon =
      result.outcome === "team" ||
      (result.outcome === "host" && isHost) ||
      (result.outcome === "guest" && !isHost);
    playGameSound(iWon ? "win" : result.outcome === "draw" ? "score" : "lose");
  }, [isHost, onResultRef, result]);

  const dispatch = useCallback(
    (action: TAction) => {
      if (isHost) {
        applyHostAction(action, "host");
      } else {
        bus.send({ t: "game-action", gameId, action });
      }
    },
    [applyHostAction, bus, gameId, isHost],
  );

  const restart = useCallback(() => {
    playGameSound("click");
    if (isHost) {
      resetHostGame();
    } else {
      bus.send({ t: "game-action", gameId, action: { __restart: true } });
    }
  }, [bus, gameId, isHost, resetHostGame]);

  const requestRematch = useCallback(() => {
    playGameSound("click");
    if (!connected) {
      restart();
      return;
    }
    const next = !myRematchRef.current;
    myRematchRef.current = next;
    setMyRematch(next);
    bus.send({ t: "game-rematch", gameId, ready: next });
    if (isHost && next && friendRematchRef.current) {
      resetHostGame();
    }
  }, [bus, connected, gameId, isHost, resetHostGame, restart]);

  return {
    state: viewState,
    dispatch,
    restart,
    result,
    myRematch,
    friendRematch,
    requestRematch,
    hostName,
    guestName,
  };
}
