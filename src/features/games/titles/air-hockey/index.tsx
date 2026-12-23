"use client";

import { useRef } from "react";
import { GameFrame, ScorePill } from "../../components/game-frame";
import type { GameSessionProps } from "../../contracts";
import { getGameById } from "../../registry";
import { useRealtimeCanvas } from "../../use-realtime-canvas";
import { AIR_HOCKEY_WIN, airHockeyConfig } from "./engine";

export function AirHockeyGame(session: GameSessionProps) {
  const def = getGameById("air-hockey")!;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rt = useRealtimeCanvas(airHockeyConfig, session, { containerRef, canvasRef });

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
          <ScorePill name={rt.hostName} score={rt.hud?.scoreHost ?? 0} active accent="#0a84ff" />
          <span className="text-xs text-subtle">/{AIR_HOCKEY_WIN}</span>
          <ScorePill
            name={rt.guestName}
            score={rt.hud?.scoreGuest ?? 0}
            active
            accent="#ff375f"
            isAi={!session.connected}
          />
        </div>
      }
      statusSlot={null}
      floatingNotice={session.role === "host" ? "Mavi tokmak (Sol) · İlk 7 gol kazanır" : "Kırmızı tokmak (Sağ) · İlk 7 gol kazanır"}
    >
      <div
        ref={containerRef}
        className="flex size-full min-h-[260px] items-center justify-center"
      >
        <canvas
          ref={canvasRef}
          {...rt.pointerHandlers}
          className="touch-none rounded-[6px] ring-1 ring-white/[0.08] select-none"
        />
      </div>
    </GameFrame>
  );
}
