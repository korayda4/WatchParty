"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/core/lib/cn";
import { Button } from "@/core/ui/button";
import { Anchor, Check, Crosshair, Fire, Shuffle, Spinner } from "@/core/ui/icons";
import { GameFrame, ScorePill } from "../../components/game-frame";
import type { GameSessionProps } from "../../contracts";
import { getGameById } from "../../registry";
import { playGameSound } from "../../sound";
import { useTurnGame } from "../../use-turn-game";
import { battleshipEngine, canPlaceShip, GRID, type Ship } from "./engine";

const COL_LABELS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"];
const SHIP_NAMES = ["Uçak Gemisi", "Kruvazör", "Muhrip", "Denizaltı", "Hücumbot"];

/** Authentic 2D top-down SVG ship hull spanning its exact grid cells. */
function ShipOverlay({
  ship,
  sunk,
  selected,
}: {
  ship: Ship;
  sunk?: boolean;
  selected?: boolean;
}) {
  if (ship.cells.length === 0) return null;
  const sorted = [...ship.cells].sort((a, b) => a - b);
  const first = sorted[0];
  const r0 = Math.floor(first / GRID);
  const c0 = first % GRID;
  const horizontal = sorted.length === 1 || Math.floor(sorted[1] / GRID) === r0;
  const span = sorted.length;

  const leftPct = (c0 / GRID) * 100;
  const topPct = (r0 / GRID) * 100;
  const widthPct = ((horizontal ? span : 1) / GRID) * 100;
  const heightPct = ((horizontal ? 1 : span) / GRID) * 100;

  // Draw horizontally in a (span*40) x 40 viewBox; rotate 90deg when vertical
  const vw = span * 40;
  const vh = 40;
  const hullFill = sunk ? "#3b1c20" : selected ? "#223b56" : "#25303f";
  const hullStroke = sunk ? "#ff453a" : selected ? "#64d2ff" : "#6b7d94";
  const deckFill = sunk ? "#261215" : "#1a222d";

  return (
    <div
      className="pointer-events-none absolute p-[2px]"
      style={{
        left: `${leftPct}%`,
        top: `${topPct}%`,
        width: `${widthPct}%`,
        height: `${heightPct}%`,
      }}
    >
      <svg
        viewBox={horizontal ? `0 0 ${vw} ${vh}` : `0 0 ${vh} ${vw}`}
        className="size-full drop-shadow-[0_2px_4px_rgba(0,0,0,0.55)]"
      >
        <g transform={horizontal ? undefined : `translate(${vh}, 0) rotate(90)`}>
          {/* Hull Silhouette (distinct bow & stern) */}
          {ship.size === 5 ? (
            // Aircraft Carrier: flat angled flight deck + control island
            <>
              <path
                d={`M6 7 L${vw - 12} 5 L${vw - 3} 14 L${vw - 3} 26 L${vw - 12} 35 L6 33 L3 26 L3 14 Z`}
                fill={hullFill}
                stroke={hullStroke}
                strokeWidth="1.4"
              />
              <line x1="12" y1="20" x2={vw - 14} y2="20" stroke="#ffffff" strokeOpacity="0.24" strokeDasharray="5 4" strokeWidth="1.2" />
              <rect x={vw * 0.52} y="25" width="24" height="7" rx="1.5" fill={deckFill} stroke={hullStroke} strokeWidth="1" />
            </>
          ) : ship.size === 3 && ship.id === 3 ? (
            // Submarine: sleek rounded cigar hull + conning tower + stern fins
            <>
              <rect x="6" y="10" width={vw - 12} height="20" rx="10" fill={hullFill} stroke={hullStroke} strokeWidth="1.4" />
              <ellipse cx={vw * 0.45} cy="20" rx="11" ry="5" fill={deckFill} stroke={hullStroke} strokeWidth="1.1" />
              <line x1="14" y1="14" x2="14" y2="26" stroke={hullStroke} strokeWidth="1.5" />
            </>
          ) : (
            // Battleship / Cruiser / Destroyer: pointed naval bow + superstructure + turrets
            <>
              <path
                d={`M5 13 L12 8 L${vw - 24} 7 L${vw - 4} 20 L${vw - 24} 33 L12 32 L5 27 Z`}
                fill={hullFill}
                stroke={hullStroke}
                strokeWidth="1.4"
              />
              <rect x={vw * 0.34} y="13" width={vw * 0.28} height="14" rx="2" fill={deckFill} stroke={hullStroke} strokeWidth="1" />
              <circle cx={vw * 0.72} cy="20" r="4" fill={deckFill} stroke={hullStroke} strokeWidth="1.1" />
              <line x1={vw * 0.72 + 3} y1="20" x2={vw * 0.72 + 12} y2="20" stroke={hullStroke} strokeWidth="1.6" />
              {ship.size >= 4 && (
                <>
                  <circle cx={vw * 0.22} cy="20" r="3.8" fill={deckFill} stroke={hullStroke} strokeWidth="1.1" />
                  <line x1={vw * 0.22 - 3} y1="20" x2={vw * 0.22 - 11} y2="20" stroke={hullStroke} strokeWidth="1.6" />
                </>
              )}
            </>
          )}
        </g>
      </svg>
    </div>
  );
}

export function BattleshipGame(session: GameSessionProps) {
  const def = getGameById("battleship")!;
  const game = useTurnGame("battleship", battleshipEngine, session);
  const state = game.state;

  const [selectedShip, setSelectedShip] = useState<number>(0);
  const [horizontal, setHorizontal] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const prevEventRef = useRef<string | null>(null);
  useEffect(() => {
    if (!state || state.lastEvent === prevEventRef.current) return;
    prevEventRef.current = state.lastEvent;
    if (state.phase === "battle" && state.lastEvent) {
      if (state.lastEvent.includes("batırıldı")) playGameSound("explode");
      else if (state.lastEvent.includes("İsabet")) playGameSound("hit");
      else if (state.lastEvent.includes("Karavana")) playGameSound("wall");
    }
  }, [state]);

  const previewCells = new Set<number>();
  let previewValid = false;
  if (state && state.phase === "setup" && !state.myReady && hoverIdx !== null) {
    const ship = state.myShips.find((s) => s.id === selectedShip);
    if (ship) {
      const r = Math.floor(hoverIdx / GRID);
      const c = hoverIdx % GRID;
      const placed = canPlaceShip(state.myShips, ship.id, ship.size, r, c, horizontal);
      if (placed) {
        previewValid = true;
        placed.forEach((p) => previewCells.add(p));
      } else {
        for (let k = 0; k < ship.size; k++) {
          const nr = horizontal ? r : r + k;
          const nc = horizontal ? c + k : c;
          if (nr < GRID && nc < GRID) previewCells.add(nr * GRID + nc);
        }
      }
    }
  }

  const mySunkCount = state
    ? state.myShips.filter((s) => s.cells.every((c) => state.enemyShots[c] === 2)).length
    : 0;
  const enemySunkCount = state ? state.enemySunkShips.length : 0;

  return (
    <GameFrame
      def={def}
      connected={session.connected}
      difficulty={session.difficulty}
      onDifficultyChange={session.onDifficultyChange}
      onExit={session.onExit}
      onRestart={game.restart}
      result={game.result}
      myRematch={game.myRematch}
      friendRematch={game.friendRematch}
      onRematch={game.requestRematch}
      floatingNotice={state?.phase === "battle" ? state.lastEvent : null}
      scoreSlot={
        state && (
          <div className="flex items-center gap-1.5">
            <ScorePill
              name={session.myName}
              score={`${state.myShips.length - mySunkCount}/${state.myShips.length}`}
              active={state.isMyTurn}
              accent="#0a84ff"
            />
            <ScorePill
              name={session.connected ? session.friendName : "Yapay Zeka"}
              score={`${state.enemyTotalShips - enemySunkCount}/${state.enemyTotalShips}`}
              active={state.phase === "battle" && !state.isMyTurn}
              accent="#ff453a"
              isAi={!session.connected}
            />
          </div>
        )
      }
    >
      {!state ? (
        <div className="flex items-center gap-2 text-sm text-muted">
          <Spinner className="size-4 animate-spin" /> Deniz haritası hazırlanıyor…
        </div>
      ) : state.phase === "setup" ? (
        <div className="flex w-full max-w-3xl flex-col items-center gap-4 md:flex-row md:items-start md:justify-center">
          {/* Setup Tactical Sea Chart (4px radius) */}
          <div className="w-full max-w-[390px] rounded-[4px] border border-line bg-surface p-3 shadow-float">
            <div className="mb-2 flex items-center justify-between text-xs text-muted">
              <span className="font-semibold text-fg">Filo Konuşlandırma</span>
              <span className="tabular-nums">Yön: {horizontal ? "Yatay" : "Dikey"}</span>
            </div>

            <div className="grid grid-cols-[18px_1fr] gap-1">
              <div />
              <div className="grid grid-cols-10 text-center text-[10px] font-medium text-subtle">
                {COL_LABELS.map((l) => (
                  <span key={l}>{l}</span>
                ))}
              </div>
              <div className="grid grid-rows-10 items-center text-right text-[10px] font-medium text-subtle">
                {Array.from({ length: GRID }).map((_, r) => (
                  <span key={r} className="pr-1">{r + 1}</span>
                ))}
              </div>

              <div
                className="relative grid grid-cols-10 overflow-hidden rounded-[4px] border border-white/10 bg-[#0d1722]"
                style={{
                  backgroundImage:
                    "radial-gradient(circle at 50% 40%, rgba(10,132,255,0.12), transparent 72%)",
                }}
                onMouseLeave={() => setHoverIdx(null)}
              >
                {Array.from({ length: GRID * GRID }).map((_, i) => {
                  const isPreview = previewCells.has(i);
                  return (
                    <button
                      key={i}
                      type="button"
                      disabled={state.myReady}
                      onMouseEnter={() => setHoverIdx(i)}
                      onClick={() => {
                        if (state.myReady) return;
                        const r = Math.floor(i / GRID);
                        const c = i % GRID;
                        playGameSound("click");
                        game.dispatch({ type: "place", shipId: selectedShip, row: r, col: c, horizontal });
                      }}
                      className={cn(
                        "aspect-square border-r border-b border-white/[0.06] transition-colors",
                        !state.myReady && "cursor-pointer hover:bg-white/[0.06]",
                        isPreview && (previewValid ? "bg-accent/35" : "bg-danger/35"),
                      )}
                    />
                  );
                })}
                {/* 2D SVG Ships layered directly on the sea grid */}
                {state.myShips.map((ship) => (
                  <ShipOverlay key={ship.id} ship={ship} selected={ship.id === selectedShip} />
                ))}
              </div>
            </div>
          </div>

          {/* Tactical Fleet Manifest */}
          <div className="flex w-full max-w-[260px] flex-col gap-3 rounded-[4px] border border-line bg-surface p-3.5 shadow-float">
            <div>
              <p className="text-[13px] font-semibold text-fg">Donanma Listesi</p>
              <p className="mt-0.5 text-xs text-muted">Bir gemi seçip haritada tıklayarak konumlandır.</p>
            </div>
            <div className="flex flex-col gap-1">
              {state.myShips.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  disabled={state.myReady}
                  onClick={() => {
                    playGameSound("click");
                    setSelectedShip(s.id);
                  }}
                  className={cn(
                    "flex cursor-pointer items-center justify-between rounded-[4px] border px-2.5 py-1.5 text-xs transition-colors",
                    selectedShip === s.id
                      ? "border-fg/25 bg-surface-3 text-fg"
                      : "border-line bg-surface-2 text-muted hover:text-fg",
                  )}
                >
                  <span className="flex items-center gap-1.5 font-medium">
                    <Anchor className="size-3.5" /> {SHIP_NAMES[s.id] ?? `Gemi ${s.id + 1}`}
                  </span>
                  <span className="flex gap-0.5">
                    {Array.from({ length: s.size }).map((_, k) => (
                      <span key={k} className="h-2 w-2.5 rounded-[2px] bg-fg/60" />
                    ))}
                  </span>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                disabled={state.myReady}
                onClick={() => {
                  playGameSound("click");
                  setHorizontal((h) => !h);
                }}
              >
                Döndür ({horizontal ? "Yatay" : "Dikey"})
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={state.myReady}
                onClick={() => {
                  playGameSound("click");
                  game.dispatch({ type: "randomize" });
                }}
              >
                <Shuffle /> Rastgele
              </Button>
            </div>
            <Button
              variant={state.myReady ? "tinted" : "primary"}
              size="md"
              disabled={state.myReady}
              onClick={() => {
                playGameSound("score");
                game.dispatch({ type: "ready" });
              }}
            >
              <Check weight="bold" /> {state.myReady ? "Rakip bekleniyor…" : "Savaşa Hazırım"}
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid w-full max-w-4xl grid-cols-1 gap-4 md:grid-cols-2">
          {/* Enemy Radar Sea Chart */}
          <div
            className={cn(
              "rounded-[4px] border bg-surface p-3 shadow-float transition-colors",
              state.isMyTurn ? "border-fg/25" : "border-line",
            )}
          >
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-fg">
                <Crosshair className="size-3.5 text-danger" /> Düşman Radarı
              </span>
              <span className="text-muted tabular-nums">Batırılan: {enemySunkCount}/{state.enemyTotalShips}</span>
            </div>
            <div className="grid grid-cols-[16px_1fr] gap-1">
              <div />
              <div className="grid grid-cols-10 text-center text-[9px] font-medium text-subtle">
                {COL_LABELS.map((l) => (
                  <span key={l}>{l}</span>
                ))}
              </div>
              <div className="grid grid-rows-10 items-center text-right text-[9px] font-medium text-subtle">
                {Array.from({ length: GRID }).map((_, r) => (
                  <span key={r} className="pr-0.5">{r + 1}</span>
                ))}
              </div>

              <div
                className="relative grid grid-cols-10 overflow-hidden rounded-[4px] border border-white/10 bg-[#0d1722]"
                style={{
                  backgroundImage:
                    "radial-gradient(circle at 50% 50%, rgba(10,132,255,0.1), transparent 72%)",
                }}
              >
                {/* Sunk enemy 2D ships appear beneath hit markers */}
                {state.enemySunkShips.map((ship) => (
                  <ShipOverlay key={ship.id} ship={ship} sunk />
                ))}
                {state.myShots.map((shot, i) => {
                  const canFire = state.isMyTurn && shot === 0;
                  return (
                    <button
                      key={i}
                      type="button"
                      disabled={!canFire}
                      onClick={() => canFire && game.dispatch({ type: "fire", index: i })}
                      className={cn(
                        "relative z-10 flex aspect-square items-center justify-center border-r border-b border-white/[0.06] transition-colors",
                        canFire ? "cursor-crosshair hover:bg-accent/20" : "cursor-default",
                        shot === 1 && "bg-white/[0.03]",
                        shot === 2 && "bg-danger/20",
                      )}
                    >
                      {shot === 1 && <span className="size-1.5 rounded-full bg-white/35" />}
                      {shot === 2 && <Fire weight="fill" className="size-3.5 text-danger drop-shadow" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Own Fleet Sea Chart */}
          <div className="rounded-[4px] border border-line bg-surface p-3 shadow-float">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-fg">
                <Anchor className="size-3.5 text-accent" /> Senin Filon
              </span>
              <span className="text-muted tabular-nums">Sağlam: {state.myShips.length - mySunkCount}/{state.myShips.length}</span>
            </div>
            <div className="grid grid-cols-[16px_1fr] gap-1">
              <div />
              <div className="grid grid-cols-10 text-center text-[9px] font-medium text-subtle">
                {COL_LABELS.map((l) => (
                  <span key={l}>{l}</span>
                ))}
              </div>
              <div className="grid grid-rows-10 items-center text-right text-[9px] font-medium text-subtle">
                {Array.from({ length: GRID }).map((_, r) => (
                  <span key={r} className="pr-0.5">{r + 1}</span>
                ))}
              </div>
              <div className="relative grid grid-cols-10 overflow-hidden rounded-[4px] border border-white/10 bg-[#0d1722]">
                {state.myShips.map((ship) => {
                  const sunk = ship.cells.every((c) => state.enemyShots[c] === 2);
                  return <ShipOverlay key={ship.id} ship={ship} sunk={sunk} />;
                })}
                {state.enemyShots.map((shot, i) => (
                  <div
                    key={i}
                    className={cn(
                      "relative z-10 flex aspect-square items-center justify-center border-r border-b border-white/[0.06]",
                      shot === 2 && "bg-danger/20",
                    )}
                  >
                    {shot === 1 && <span className="size-1.5 rounded-full bg-white/30" />}
                    {shot === 2 && <Fire weight="fill" className="size-3.5 text-danger" />}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </GameFrame>
  );
}
