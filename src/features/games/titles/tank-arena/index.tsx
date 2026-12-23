"use client";

import { useRef } from "react";
import { GameFrame, ScorePill } from "../../components/game-frame";
import type { GameSessionProps } from "../../contracts";
import { getGameById } from "../../registry";
import { useRealtimeCanvas } from "../../use-realtime-canvas";
import { POWER_META, TANK_STAGES, tankArenaConfig } from "./engine";

export function TankArenaGame(session: GameSessionProps) {
  const def = getGameById("tank-arena")!;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rt = useRealtimeCanvas(tankArenaConfig, session, { containerRef, canvasRef });

  const hud = rt.hud;
  const myPower = session.role === "host" ? hud?.hostPower : hud?.guestPower;
  const myPowerTime = session.role === "host" ? hud?.hostPowerTime ?? 0 : hud?.guestPowerTime ?? 0;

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
      floatingNotice={
        myPower
          ? `${POWER_META[myPower].short} ${POWER_META[myPower].label} aktif (${myPowerTime}sn)`
          : "WASD: Sür · Fare: Nişan · Tık: Ateş (5 mermi şarjör)"
      }
      scoreSlot={
        <div className="flex items-center gap-1.5">
          <ScorePill name="Bölüm" score={`${hud?.stage ?? 1}/${TANK_STAGES}`} active accent="#0a84ff" isTeam />
          <ScorePill name="Düşman" score={hud?.enemiesLeft ?? 0} active accent="#ff453a" isAi />
        </div>
      }
      statusSlot={
        myPower ? (
          <span
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface-2 px-2.5 text-xs font-medium text-fg tabular-nums"
          >
            <span style={{ color: POWER_META[myPower].color }}>{POWER_META[myPower].short}</span>
            {POWER_META[myPower].label} · {myPowerTime}s
          </span>
        ) : null
      }
    >
      <div ref={containerRef} className="flex size-full min-h-[260px] items-center justify-center">
        <canvas
          ref={canvasRef}
          {...rt.pointerHandlers}
          className="cursor-crosshair touch-none rounded-[6px] ring-1 ring-white/[0.08] select-none"
        />
      </div>
    </GameFrame>
  );
}
