"use client";

import { useRef } from "react";
import { Button } from "@/core/ui/button";
import { Bomb } from "@/core/ui/icons";
import { GameFrame, ScorePill } from "../../components/game-frame";
import type { GameSessionProps } from "../../contracts";
import { getGameById } from "../../registry";
import { useRealtimeCanvas } from "../../use-realtime-canvas";
import { BM_STAGES, bomberArenaConfig } from "./engine";

export function BomberArenaGame(session: GameSessionProps) {
  const def = getGameById("bomber-arena")!;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rt = useRealtimeCanvas(bomberArenaConfig, session, { containerRef, canvasRef });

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
      scoreSlot={
        <div className="flex items-center gap-1.5">
          <ScorePill name="Arena" score={`${hud?.stage ?? 1}/${BM_STAGES}`} active accent="#ff9f0a" isTeam />
          <ScorePill name="AI Bot" score={hud?.botsLeft ?? 2} active accent="#ff453a" isAi />
        </div>
      }
      statusSlot={
        <Button variant="secondary" size="sm" onClick={rt.triggerSpecial}>
          <Bomb weight="fill" /> Bomba Bırak
        </Button>
      }
      floatingNotice="WASD / Oklar: Hareket · Boşluk: Bomba bırak"
    >
      <div ref={containerRef} className="flex size-full min-h-[260px] items-center justify-center">
        <canvas
          ref={canvasRef}
          {...rt.pointerHandlers}
          className="touch-none rounded-[6px] ring-1 ring-white/[0.08] select-none"
        />
      </div>
    </GameFrame>
  );
}
