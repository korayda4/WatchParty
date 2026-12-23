"use client";

import { useMemo, useRef, useState } from "react";
import { cn } from "@/core/lib/cn";
import { GameFrame, ScorePill } from "../../components/game-frame";
import type { GameSessionProps } from "../../contracts";
import { getGameById } from "../../registry";
import { playGameSound } from "../../sound";
import { useRealtimeCanvas } from "../../use-realtime-canvas";
import { createArenaSoccerConfig, type SoccerMode } from "./engine";

function fmtClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

export function ArenaSoccerGame(session: GameSessionProps) {
  const [soccerMode, setSoccerMode] = useState<SoccerMode>("2v2");
  return (
    <ArenaSoccerSession
      key={soccerMode}
      session={session}
      soccerMode={soccerMode}
      onModeChange={setSoccerMode}
    />
  );
}

function ArenaSoccerSession({
  session,
  soccerMode,
  onModeChange,
}: {
  session: GameSessionProps;
  soccerMode: SoccerMode;
  onModeChange: (m: SoccerMode) => void;
}) {
  const def = getGameById("arena-soccer")!;
  const config = useMemo(() => createArenaSoccerConfig(soccerMode), [soccerMode]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rt = useRealtimeCanvas(config, session, { containerRef, canvasRef });

  const hud = rt.hud;

  return (
    <GameFrame
      def={def}
      connected={session.connected}
      difficulty={session.difficulty}
      onDifficultyChange={session.onDifficultyChange}
      onExit={session.onExit}
      onRestart={rt.restart}
      result={rt.result}
      myRematch={rt.myRematch}
      friendRematch={rt.friendRematch}
      onRematch={rt.requestRematch}
      paused={rt.paused}
      floatingNotice="WASD / Oklar: Koş · Boşluk / Tık: Şut & Pas"
      scoreSlot={
        <div className="flex items-center gap-1.5">
          <ScorePill
            name={soccerMode === "1v1" ? rt.hostName : "Takım"}
            score={hud?.scoreBlue ?? 0}
            active
            accent="#0a84ff"
            isTeam={soccerMode === "2v2"}
          />
          <span className="inline-flex h-8 items-center rounded-md border border-line bg-surface-2 px-2.5 text-xs font-semibold text-fg tabular-nums">
            {hud?.overtime ? "ALTIN GOL" : fmtClock(hud?.timeLeft ?? 120)}
          </span>
          <ScorePill
            name={soccerMode === "1v1" ? rt.guestName : "AI"}
            score={hud?.scoreRed ?? 0}
            active
            accent="#ff453a"
            isAi={soccerMode === "2v2" || !session.connected}
          />
        </div>
      }
      statusSlot={
        <div className="inline-flex items-center gap-0.5 rounded-md border border-line bg-surface-2 p-0.5">
          {(["2v2", "1v1"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                playGameSound("click");
                onModeChange(m);
              }}
              className={cn(
                "h-7 cursor-pointer rounded-[4px] px-2 text-xs font-medium transition-colors",
                soccerMode === m ? "bg-surface-3 text-fg" : "text-muted hover:text-fg",
              )}
            >
              {m === "2v2" ? "2v2 AI" : "1v1"}
            </button>
          ))}
        </div>
      }
    >
      <div ref={containerRef} className="flex size-full min-h-[260px] items-center justify-center">
        <canvas
          ref={canvasRef}
          {...rt.pointerHandlers}
          onClick={() => rt.triggerSpecial()}
          className="touch-none rounded-[6px] select-none"
        />
      </div>
    </GameFrame>
  );
}
