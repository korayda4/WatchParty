"use client";

import type { MessageBus } from "@/core/realtime/contracts";
import { Ambient } from "@/core/ui/ambient";
import type { RoomMessage, RoomRole } from "@/features/room/protocol";
import { GAMES, getGameById } from "../registry";
import type { GameRoom } from "../use-game-room";
import { GameHub } from "./game-hub";

/**
 * Embedded directly inside the WatchParty stage, sharing the exact same
 * `<Ambient />` watch-screen backdrop so Watch ↔ Games feels seamless.
 */
export function GamesStage({
  games,
  bus,
  role,
  connected,
  myName,
  friendName,
  latencyMs,
}: {
  games: GameRoom;
  bus: MessageBus<RoomMessage>;
  role: RoomRole;
  connected: boolean;
  myName: string;
  friendName: string;
  latencyMs: number | null;
}) {
  const activeDef = games.activeGame ? getGameById(games.activeGame) : null;
  const ActiveComponent = activeDef?.Component;

  return (
    <div className="relative size-full overflow-hidden">
      <Ambient />
      <div className="relative z-10 size-full">
        {!activeDef || !ActiveComponent ? (
          <GameHub
            games={GAMES}
            role={role}
            connected={connected}
            myName={myName}
            friendName={friendName}
            difficulty={games.difficulty}
            scores={games.scores}
            onDifficultyChange={games.setDifficulty}
            onSelectGame={(id) => games.selectGame(id)}
          />
        ) : (
          <ActiveComponent
            key={activeDef.id}
            bus={bus}
            role={role}
            connected={connected}
            myName={myName}
            friendName={friendName}
            difficulty={games.difficulty}
            onDifficultyChange={games.setDifficulty}
            onExit={() => games.selectGame(null)}
            onResult={games.recordResult}
            latencyMs={latencyMs}
          />
        )}
      </div>
    </div>
  );
}
