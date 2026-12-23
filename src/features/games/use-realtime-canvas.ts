"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useLatest } from "@/core/hooks/use-latest";
import type { GameId, GameSessionProps, MatchResult } from "./contracts";
import { playGameSound } from "./sound";

export type PointerInput = {
  x: number;
  y: number;
  down: boolean;
  /** Keyboard directional vector (-1..1) for real-time arcade games (Soccer, Tanks, Bomberman). */
  mx?: number;
  my?: number;
  /** Optional trigger pulse (e.g., kick, shoot, bomb, EMP). */
  special?: boolean;
};

export type RealtimeSimConfig<TSim, TSnapshot, THud> = {
  gameId: GameId;
  /** Virtual world aspect ratio (width / height), e.g., 16/10. */
  aspect: number;
  createSim: (opts: { connected: boolean; difficulty: GameSessionProps["difficulty"]; matchSeq: number }) => TSim;
  step: (
    sim: TSim,
    dt: number,
    inputs: { host: PointerInput; guest: PointerInput },
    opts: { connected: boolean; difficulty: GameSessionProps["difficulty"] },
  ) => void;
  toSnapshot: (sim: TSim) => TSnapshot;
  /** Smoothly interpolate Guest's displayed snapshot toward the latest received snapshot. */
  lerpSnapshot?: (current: TSnapshot, target: TSnapshot, alpha: number) => TSnapshot;
  render: (
    ctx: CanvasRenderingContext2D,
    snapshot: TSnapshot,
    size: { w: number; h: number },
    role: GameSessionProps["role"],
  ) => void;
  getHud: (snapshot: TSnapshot) => THud;
  getResult: (
    snapshot: TSnapshot,
    names: { hostName: string; guestName: string; connected: boolean },
  ) => MatchResult | null;
};

const SEND_INTERVAL_MS = 32; // ~31Hz sync over WebRTC DataChannel

/**
 * Reusable HiDPI 60fps Canvas + Host-Authoritative physics + Guest interpolation runner.
 * Used by Air Hockey, Co-op Boss Pong, and Co-op Orbit Defense.
 */
export function useRealtimeCanvas<TSim, TSnapshot, THud>(
  config: RealtimeSimConfig<TSim, TSnapshot, THud>,
  session: GameSessionProps,
  refs: {
    containerRef: RefObject<HTMLDivElement | null>;
    canvasRef: RefObject<HTMLCanvasElement | null>;
  },
) {
  const { containerRef, canvasRef } = refs;
  const { bus, role, connected, myName, friendName, difficulty, onResult } = session;
  const isHost = role === "host";
  const hostName = isHost ? myName : friendName;
  const guestName = isHost ? (connected ? friendName : "Yapay Zeka") : myName;

  const cfgRef = useLatest(config);
  const connectedRef = useLatest(connected);
  const difficultyRef = useLatest(difficulty);
  const onResultRef = useLatest(onResult);

  const sizeRef = useRef({ w: 800, h: 500 });

  const matchSeqRef = useRef(1);
  const seqRef = useRef(1);
  const simRef = useRef<TSim | null>(null);
  const latestSnapRef = useRef<TSnapshot | null>(null);
  const renderSnapRef = useRef<TSnapshot | null>(null);

  const localInputRef = useRef<PointerInput>({ x: 0.5, y: 0.5, down: false, mx: 0, my: 0 });
  const remoteInputRef = useRef<PointerInput>({ x: 0.5, y: 0.5, down: false, mx: 0, my: 0 });
  const keysRef = useRef(new Set<string>());

  // Keyboard WASD / Arrow + Space tracking for real-time arcade games
  useEffect(() => {
    const syncKeys = () => {
      const k = keysRef.current;
      const left = k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0;
      const right = k.has("KeyD") || k.has("ArrowRight") ? 1 : 0;
      const up = k.has("KeyW") || k.has("ArrowUp") ? 1 : 0;
      const down = k.has("KeyS") || k.has("ArrowDown") ? 1 : 0;
      localInputRef.current.mx = right - left;
      localInputRef.current.my = down - up;
    };
    const isTyping = (target: EventTarget | null) =>
      target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
    const onDown = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
        e.preventDefault();
      }
      if (e.code === "Space" && !e.repeat) {
        localInputRef.current.special = true;
      }
      keysRef.current.add(e.code);
      syncKeys();
    };
    const onUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
      syncKeys();
    };
    const onBlur = () => {
      keysRef.current.clear();
      syncKeys();
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  const [hud, setHud] = useState<THud | null>(null);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [startedWithFriend, setStartedWithFriend] = useState(connected);
  const paused = startedWithFriend && !connected;
  const pausedRef = useLatest(paused);

  const [myRematch, setMyRematch] = useState(false);
  const [friendRematch, setFriendRematch] = useState(false);
  const myRematchRef = useRef(false);
  const friendRematchRef = useRef(false);
  const reportedRef = useRef<string | null>(null);

  const initSim = useCallback(() => {
    matchSeqRef.current += 1;
    setStartedWithFriend(connectedRef.current);
    const sim = cfgRef.current.createSim({
      connected: connectedRef.current,
      difficulty: difficultyRef.current,
      matchSeq: matchSeqRef.current,
    });
    simRef.current = sim;
    const snap = cfgRef.current.toSnapshot(sim);
    latestSnapRef.current = snap;
    renderSnapRef.current = snap;
    setHud(cfgRef.current.getHud(snap));
    setResult(null);
    myRematchRef.current = false;
    friendRematchRef.current = false;
    setMyRematch(false);
    setFriendRematch(false);
    if (isHost) {
      seqRef.current += 1;
      bus.send({ t: "game-state", gameId: cfgRef.current.gameId, seq: seqRef.current, state: snap });
    }
  }, [bus, cfgRef, connectedRef, difficultyRef, isHost]);

  // Initialize sim once on mount (Host creates sim inside ref; HUD updates on first rAF tick)
  useEffect(() => {
    if (isHost) {
      if (!simRef.current) {
        const sim = cfgRef.current.createSim({
          connected: connectedRef.current,
          difficulty: difficultyRef.current,
          matchSeq: matchSeqRef.current,
        });
        simRef.current = sim;
        const snap = cfgRef.current.toSnapshot(sim);
        latestSnapRef.current = snap;
        renderSnapRef.current = snap;
        seqRef.current += 1;
        bus.send({ t: "game-state", gameId: cfgRef.current.gameId, seq: seqRef.current, state: snap });
      }
    } else {
      bus.send({ t: "game-action", gameId: cfgRef.current.gameId, action: { __sync: true } });
    }
  }, [bus, cfgRef, connectedRef, difficultyRef, isHost]);

  // Resync latest snapshot when peer reconnects
  useEffect(() => {
    if (connected && isHost && latestSnapRef.current) {
      seqRef.current += 1;
      bus.send({ t: "game-state", gameId: cfgRef.current.gameId, seq: seqRef.current, state: latestSnapRef.current });
    }
  }, [bus, cfgRef, connected, isHost]);

  // Network listeners
  useEffect(() => {
    const gameId = config.gameId;
    const offs = [
      bus.on("game-input", (m) => {
        if (!isHost || m.gameId !== gameId) return;
        const inp = m.input as PointerInput | null;
        if (!inp || typeof inp.x !== "number" || typeof inp.y !== "number") return;
        remoteInputRef.current = {
          x: Math.max(0, Math.min(1, inp.x)),
          y: Math.max(0, Math.min(1, inp.y)),
          down: !!inp.down,
          mx: typeof inp.mx === "number" ? Math.max(-1, Math.min(1, inp.mx)) : 0,
          my: typeof inp.my === "number" ? Math.max(-1, Math.min(1, inp.my)) : 0,
          special: !!inp.special || remoteInputRef.current.special,
        };
      }),
      bus.on("game-state", (m) => {
        if (isHost || m.gameId !== gameId) return;
        const snap = m.state as TSnapshot;
        latestSnapRef.current = snap;
        if (!renderSnapRef.current) renderSnapRef.current = snap;
      }),
      bus.on("game-action", (m) => {
        if (!isHost || m.gameId !== gameId) return;
        const raw = m.action as Record<string, unknown> | null;
        if (raw?.__restart) initSim();
        else if (raw?.__sync && latestSnapRef.current) {
          seqRef.current += 1;
          bus.send({ t: "game-state", gameId, seq: seqRef.current, state: latestSnapRef.current });
        }
      }),
      bus.on("game-rematch", (m) => {
        if (m.gameId !== gameId) return;
        friendRematchRef.current = !!m.ready;
        setFriendRematch(!!m.ready);
        if (isHost && m.ready && myRematchRef.current) initSim();
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [bus, config.gameId, initSim, isHost]);

  // ResizeObserver for crisp HiDPI canvas sizing
  useEffect(() => {
    const el = containerRef.current;
    const canvas = canvasRef.current;
    if (!el || !canvas) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      const aspect = cfgRef.current.aspect;
      let w = rect.width;
      let h = w / aspect;
      if (h > rect.height) {
        h = rect.height;
        w = h * aspect;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${Math.round(w)}px`;
      canvas.style.height = `${Math.round(h)}px`;
      sizeRef.current = { w, h };
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [canvasRef, cfgRef, containerRef]);

  // Main 60fps loop
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastSend = 0;
    let lastHud = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;

      if (isHost && simRef.current) {
        if (!pausedRef.current) {
          cfgRef.current.step(
            simRef.current,
            dt,
            { host: localInputRef.current, guest: remoteInputRef.current },
            { connected: connectedRef.current, difficulty: difficultyRef.current },
          );
          // Clear one-shot special trigger flags after step consumes them
          localInputRef.current.special = false;
          remoteInputRef.current.special = false;
        }
        const snap = cfgRef.current.toSnapshot(simRef.current);
        latestSnapRef.current = snap;
        renderSnapRef.current = snap;

        if (connectedRef.current && now - lastSend >= SEND_INTERVAL_MS) {
          lastSend = now;
          seqRef.current += 1;
          bus.send({ t: "game-state", gameId: cfgRef.current.gameId, seq: seqRef.current, state: snap });
        }
      } else if (!isHost) {
        if (connectedRef.current && now - lastSend >= SEND_INTERVAL_MS) {
          lastSend = now;
          bus.send({ t: "game-input", gameId: cfgRef.current.gameId, input: localInputRef.current });
          localInputRef.current.special = false;
        }
        if (latestSnapRef.current) {
          if (renderSnapRef.current && cfgRef.current.lerpSnapshot) {
            renderSnapRef.current = cfgRef.current.lerpSnapshot(
              renderSnapRef.current,
              latestSnapRef.current,
              Math.min(1, dt * 18),
            );
          } else {
            renderSnapRef.current = latestSnapRef.current;
          }
        }
      }

      const snap = renderSnapRef.current;
      const canvas = canvasRef.current;
      if (snap && canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const { w, h } = sizeRef.current;
          const dpr = canvas.width / Math.max(1, w);
          ctx.save();
          ctx.scale(dpr, dpr);
          cfgRef.current.render(ctx, snap, { w, h }, role);
          ctx.restore();
        }
      }

      if (snap && now - lastHud >= 100) {
        lastHud = now;
        setHud(cfgRef.current.getHud(snap));
        const res = cfgRef.current.getResult(snap, {
          hostName,
          guestName,
          connected: connectedRef.current,
        });
        setResult((prev) => (prev?.matchId === res?.matchId ? prev : res));
        if (res && reportedRef.current !== res.matchId) {
          reportedRef.current = res.matchId;
          onResultRef.current(res);
          const iWon =
            res.outcome === "team" ||
            (res.outcome === "host" && isHost) ||
            (res.outcome === "guest" && !isHost);
          playGameSound(iWon ? "win" : res.outcome === "draw" ? "score" : "lose");
        }
      }
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [bus, canvasRef, cfgRef, connectedRef, difficultyRef, guestName, hostName, isHost, onResultRef, pausedRef, role]);

  const updatePointer = useCallback((clientX: number, clientY: number, down?: boolean) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    localInputRef.current = {
      ...localInputRef.current,
      x,
      y,
      down: down !== undefined ? down : localInputRef.current.down,
    };
  }, [canvasRef]);

  const triggerSpecial = useCallback(() => {
    localInputRef.current = { ...localInputRef.current, special: true };
  }, []);

  const restart = useCallback(() => {
    playGameSound("click");
    if (isHost) initSim();
    else bus.send({ t: "game-action", gameId: cfgRef.current.gameId, action: { __restart: true } });
  }, [bus, cfgRef, initSim, isHost]);

  const requestRematch = useCallback(() => {
    playGameSound("click");
    if (!connected) {
      restart();
      return;
    }
    const next = !myRematchRef.current;
    myRematchRef.current = next;
    setMyRematch(next);
    bus.send({ t: "game-rematch", gameId: cfgRef.current.gameId, ready: next });
    if (isHost && next && friendRematchRef.current) initSim();
  }, [bus, cfgRef, connected, initSim, isHost, restart]);

  const pointerHandlers = {
    onPointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => updatePointer(e.clientX, e.clientY),
    onPointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      updatePointer(e.clientX, e.clientY, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLCanvasElement>) => updatePointer(e.clientX, e.clientY, false),
    onPointerCancel: (e: React.PointerEvent<HTMLCanvasElement>) => updatePointer(e.clientX, e.clientY, false),
  };

  return {
    pointerHandlers,
    triggerSpecial,
    hud,
    result,
    paused,
    restart,
    myRematch,
    friendRematch,
    requestRematch,
    hostName,
    guestName,
  };
}
