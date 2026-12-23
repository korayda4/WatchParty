"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLatest } from "@/core/hooks/use-latest";
import { cn } from "@/core/lib/cn";
import { Button } from "@/core/ui/button";
import { Play } from "@/core/ui/icons";
import { GameFrame, ScorePill } from "../../components/game-frame";
import type { GameSessionProps, MatchResult } from "../../contracts";
import { getGameById } from "../../registry";
import { playGameSound } from "../../sound";
import {
  applyTdAction,
  createTdSim,
  getTdResult,
  renderTdCanvas,
  sellValue,
  stepTdSim,
  TD_H,
  TD_MAX_WAVES,
  TD_PLOTS,
  TD_W,
  toTdSnapshot,
  TOWER_SPECS,
  upgradeCost,
  type TdAction,
  type TdSim,
  type TdSnap,
  type TowerKind,
} from "./engine";

const TOWER_LIST: TowerKind[] = ["laser", "cannon", "frost", "sniper"];

export function TowerDefenseGame(session: GameSessionProps) {
  const def = getGameById("tower-defense")!;
  const { bus, role, connected, difficulty, onResult } = session;
  const isHost = role === "host";

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef({ w: 800, h: 500 });

  const matchSeqRef = useRef(1);
  const seqRef = useRef(1);
  const simRef = useRef<TdSim | null>(null);
  const snapRef = useRef<TdSnap | null>(null);
  const selectedPlotRef = useRef<number | null>(null);
  const [selectedPlot, setSelectedPlot] = useState<number | null>(null);
  const [snap, setSnap] = useState<TdSnap | null>(null);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [myRematch, setMyRematch] = useState(false);
  const [friendRematch, setFriendRematch] = useState(false);
  const myRematchRef = useRef(false);
  const friendRematchRef = useRef(false);
  const reportedRef = useRef<string | null>(null);

  const connectedRef = useLatest(connected);
  const difficultyRef = useLatest(difficulty);
  const onResultRef = useLatest(onResult);

  const resetMatch = useCallback(() => {
    matchSeqRef.current += 1;
    const sim = createTdSim(matchSeqRef.current);
    simRef.current = sim;
    const nextSnap = toTdSnapshot(sim);
    snapRef.current = nextSnap;
    setSnap(nextSnap);
    setResult(null);
    setSelectedPlot(null);
    selectedPlotRef.current = null;
    myRematchRef.current = false;
    friendRematchRef.current = false;
    setMyRematch(false);
    setFriendRematch(false);
    if (isHost) {
      seqRef.current += 1;
      bus.send({ t: "game-state", gameId: "tower-defense", seq: seqRef.current, state: nextSnap });
    }
  }, [bus, isHost]);

  useEffect(() => {
    if (isHost) {
      if (!simRef.current) {
        simRef.current = createTdSim(1);
        snapRef.current = toTdSnapshot(simRef.current);
        seqRef.current += 1;
        bus.send({ t: "game-state", gameId: "tower-defense", seq: seqRef.current, state: snapRef.current });
      }
    } else {
      bus.send({ t: "game-action", gameId: "tower-defense", action: { __sync: true } });
    }
  }, [bus, isHost]);

  useEffect(() => {
    const offs = [
      bus.on("game-state", (m) => {
        if (isHost || m.gameId !== "tower-defense") return;
        snapRef.current = m.state as TdSnap;
      }),
      bus.on("game-action", (m) => {
        if (!isHost || m.gameId !== "tower-defense") return;
        const raw = m.action as Record<string, unknown> | null;
        if (raw?.__restart) {
          resetMatch();
          return;
        }
        if (raw?.__sync && snapRef.current) {
          seqRef.current += 1;
          bus.send({ t: "game-state", gameId: "tower-defense", seq: seqRef.current, state: snapRef.current });
          return;
        }
        if (simRef.current) applyTdAction(simRef.current, m.action as TdAction);
      }),
      bus.on("game-rematch", (m) => {
        if (m.gameId !== "tower-defense") return;
        friendRematchRef.current = !!m.ready;
        setFriendRematch(!!m.ready);
        if (isHost && m.ready && myRematchRef.current) resetMatch();
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [bus, isHost, resetMatch]);

  useEffect(() => {
    const el = containerRef.current;
    const canvas = canvasRef.current;
    if (!el || !canvas) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      const aspect = TD_W / TD_H;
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
  }, []);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastSend = 0;
    let lastUi = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;

      if (isHost && simRef.current) {
        stepTdSim(simRef.current, dt, difficultyRef.current);
        const s = toTdSnapshot(simRef.current);
        snapRef.current = s;
        if (connectedRef.current && now - lastSend >= 40) {
          lastSend = now;
          seqRef.current += 1;
          bus.send({ t: "game-state", gameId: "tower-defense", seq: seqRef.current, state: s });
        }
      }

      const cur = snapRef.current;
      const canvas = canvasRef.current;
      if (cur && canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const { w, h } = sizeRef.current;
          const dpr = canvas.width / Math.max(1, w);
          ctx.save();
          ctx.scale(dpr, dpr);
          renderTdCanvas(ctx, cur, { w, h }, selectedPlotRef.current);
          ctx.restore();
        }
      }

      if (cur && now - lastUi >= 110) {
        lastUi = now;
        setSnap(cur);
        const res = getTdResult(cur);
        setResult((prev) => (prev?.matchId === res?.matchId ? prev : res));
        if (res && reportedRef.current !== res.matchId) {
          reportedRef.current = res.matchId;
          onResultRef.current(res);
          playGameSound(res.outcome === "team" ? "win" : "lose");
        }
      }
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [bus, connectedRef, difficultyRef, isHost, onResultRef]);

  const sendAction = (action: TdAction) => {
    if (isHost && simRef.current) {
      applyTdAction(simRef.current, action);
    } else {
      bus.send({ t: "game-action", gameId: "tower-defense", action });
    }
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * TD_W;
    const y = ((e.clientY - rect.top) / rect.height) * TD_H;
    let closest: number | null = null;
    let minD = 0.095;
    for (const plot of TD_PLOTS) {
      const d = Math.hypot(plot.x - x, plot.y - y);
      if (d < minD) {
        minD = d;
        closest = plot.id;
      }
    }
    selectedPlotRef.current = closest;
    setSelectedPlot(closest);
    if (closest !== null) playGameSound("click");
  };

  const selectedTower =
    selectedPlot !== null ? snap?.towers.find((t) => t.pid === selectedPlot) ?? null : null;

  return (
    <GameFrame
      def={def}
      connected={session.connected}
      difficulty={session.difficulty}
      onDifficultyChange={session.onDifficultyChange}
      onExit={session.onExit}
      onRestart={() => {
        playGameSound("click");
        if (isHost) resetMatch();
        else bus.send({ t: "game-action", gameId: "tower-defense", action: { __restart: true } });
      }}
      result={result}
      myRematch={myRematch}
      friendRematch={friendRematch}
      onRematch={() => {
        playGameSound("click");
        if (!connected) {
          resetMatch();
          return;
        }
        const next = !myRematchRef.current;
        myRematchRef.current = next;
        setMyRematch(next);
        bus.send({ t: "game-rematch", gameId: "tower-defense", ready: next });
        if (isHost && next && friendRematchRef.current) resetMatch();
      }}
      scoreSlot={
        <div className="flex items-center gap-1.5">
          <ScorePill name="Altın" score={snap?.gold ?? 175} active accent="#ffd60a" isTeam />
          <ScorePill name="Kale" score={`${snap?.lives ?? 20}/20`} active accent="#30d158" isTeam />
          <ScorePill name="Dalga" score={`${snap?.wave ?? 0}/${TD_MAX_WAVES}`} active={!!snap?.wa} accent="#ff453a" isAi />
        </div>
      }
      statusSlot={
        !snap?.wa && (snap?.wave ?? 0) < TD_MAX_WAVES ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => sendAction({ type: "start-wave" })}
          >
            <Play weight="fill" />
            Dalga {(snap?.wave ?? 0) + 1} ({Math.max(1, Math.ceil(snap?.nwi ?? 9))}s)
          </Button>
        ) : null
      }
      floatingNotice={
        snap && !snap.wa && snap.wave < TD_MAX_WAVES
          ? `Dalga ${snap.wave + 1} otomatik başlıyor — kulelerini kur veya yükselt!`
          : null
      }
    >
      <div className="flex size-full flex-col items-center gap-2.5">
        <div ref={containerRef} className="flex min-h-[220px] w-full flex-1 items-center justify-center">
          <canvas
            ref={canvasRef}
            onClick={handleCanvasClick}
            className="cursor-pointer rounded-[4px] ring-1 ring-white/[0.08] select-none"
          />
        </div>

        {/* Clean GitHub-style Bottom Tower Bar */}
        <div className="flex w-full max-w-2xl flex-wrap items-center justify-between gap-2 rounded-[4px] border border-line bg-surface/90 px-3 py-2 text-xs">
          {selectedPlot === null ? (
            <span className="text-muted">
              Kule dikmek veya yükseltmek için haritadaki <strong>+</strong> noktalarından birine tıkla.
            </span>
          ) : selectedTower ? (
            <>
              <div className="flex items-center gap-2">
                <span
                  className="size-2.5 rounded-full"
                  style={{ backgroundColor: TOWER_SPECS[selectedTower.k].color }}
                />
                <strong className="text-fg">
                  {TOWER_SPECS[selectedTower.k].name} Kulesi · Sv.{selectedTower.lv}
                </strong>
                <span className="text-muted">{TOWER_SPECS[selectedTower.k].desc}</span>
              </div>
              <div className="flex items-center gap-1.5">
                {selectedTower.lv < 3 ? (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={(snap?.gold ?? 0) < upgradeCost(selectedTower.k, selectedTower.lv)}
                    onClick={() => sendAction({ type: "upgrade", plotId: selectedPlot })}
                  >
                    Yükselt ({upgradeCost(selectedTower.k, selectedTower.lv)} Altın)
                  </Button>
                ) : (
                  <span className="rounded bg-surface-2 px-2 py-1 text-muted">Maks. Seviye</span>
                )}
                <Button
                  variant="danger-soft"
                  size="sm"
                  onClick={() => sendAction({ type: "sell", plotId: selectedPlot })}
                >
                  Sat (+{sellValue(selectedTower.k, selectedTower.lv)})
                </Button>
              </div>
            </>
          ) : (
            <div className="flex w-full flex-wrap items-center justify-between gap-1.5">
              <span className="text-muted">Kule seç:</span>
              <div className="flex flex-wrap items-center gap-1.5">
                {TOWER_LIST.map((kind) => {
                  const spec = TOWER_SPECS[kind];
                  const canAfford = (snap?.gold ?? 0) >= spec.cost;
                  return (
                    <button
                      key={kind}
                      type="button"
                      disabled={!canAfford}
                      onClick={() => sendAction({ type: "build", plotId: selectedPlot, kind })}
                      className={cn(
                        "inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-surface-2 px-2.5 text-xs font-medium transition-colors",
                        canAfford ? "cursor-pointer text-fg hover:bg-surface-3" : "cursor-default opacity-45",
                      )}
                    >
                      <span className="size-2 rounded-full" style={{ backgroundColor: spec.color }} />
                      <span>{spec.name}</span>
                      <span className="text-muted tabular-nums">{spec.cost}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </GameFrame>
  );
}
