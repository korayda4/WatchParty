"use client";

import { useRef } from "react";
import { GameFrame, ScorePill } from "../../components/game-frame";
import type { GameSessionProps } from "../../contracts";
import { getGameById } from "../../registry";
import { useRealtimeCanvas } from "../../use-realtime-canvas";
import { pool8BallConfig, type BallGroup } from "./engine";

function groupText(g: BallGroup, solidsLeft: number, stripesLeft: number): string {
  if (!g) return "Açık";
  return g === "solid" ? `Düz · ${solidsLeft}` : `Çizgili · ${stripesLeft}`;
}

export function Pool8BallGame(session: GameSessionProps) {
  const def = getGameById("pool-8ball")!;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rt = useRealtimeCanvas(pool8BallConfig, session, { containerRef, canvasRef });

  const hud = rt.hud;
  const isMyTurn = !!hud && hud.phase === "aim" && hud.turn === session.role;
  const notice = hud
    ? isMyTurn
      ? `Vuruş sırası sende · ${hud.message}`
      : hud.message
    : null;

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
      floatingNotice={notice}
      scoreSlot={
        <div className="flex items-center gap-1.5">
          <ScorePill
            name={rt.hostName}
            score={groupText(hud?.hostGroup ?? null, hud?.solidsLeft ?? 7, hud?.stripesLeft ?? 7)}
            active={hud?.turn === "host"}
            accent="#0a84ff"
          />
          <ScorePill
            name={rt.guestName}
            score={groupText(hud?.guestGroup ?? null, hud?.solidsLeft ?? 7, hud?.stripesLeft ?? 7)}
            active={hud?.turn === "guest"}
            accent="#30d158"
            isAi={!session.connected}
          />
        </div>
      }
    >
      <div ref={containerRef} className="flex size-full min-h-[260px] items-center justify-center">
        <canvas
          ref={canvasRef}
          {...rt.pointerHandlers}
          className="cursor-crosshair touch-none rounded-[6px] ring-1 ring-white/[0.08] shadow-float select-none"
        />
      </div>
    </GameFrame>
  );
}
