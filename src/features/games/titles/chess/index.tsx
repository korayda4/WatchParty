"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/core/lib/cn";
import { Spinner } from "@/core/ui/icons";
import { GameFrame, ScorePill } from "../../components/game-frame";
import type { GameSessionProps } from "../../contracts";
import { getGameById } from "../../registry";
import { playGameSound } from "../../sound";
import { useTurnGame } from "../../use-turn-game";
import { chessEngine, getLegalMoves, type Color, type Piece, type PieceType } from "./engine";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const PIECE_GLYPH: Record<Color, Record<PieceType, string>> = {
  w: { k: "♔", q: "♕", r: "♖", b: "♗", n: "♘", p: "♙" },
  b: { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" },
};

/** Clean custom Staunton-style SVG glyphs for razor-sharp rendering on dark & light slate squares. */
function ChessPieceIcon({ piece }: { piece: Piece }) {
  const isWhite = piece.color === "w";
  const fill = isWhite ? "#f4f6f8" : "#181c23";
  const stroke = isWhite ? "#1c2128" : "#94a3b8";

  return (
    <svg viewBox="0 0 45 45" className="size-[82%] drop-shadow-[0_2px_3px_rgba(0,0,0,0.45)] select-none">
      <g fill={fill} stroke={stroke} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        {piece.type === "p" && (
          <path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" />
        )}
        {piece.type === "r" && (
          <>
            <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" />
            <path d="M34 14l-3 3H14l-3-3" />
            <path d="M31 17v12.5H14V17" />
            <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
          </>
        )}
        {piece.type === "n" && (
          <>
            <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" />
            <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" />
            <circle cx="15" cy="15.5" r="0.8" fill={stroke} />
          </>
        )}
        {piece.type === "b" && (
          <>
            <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z" />
            <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
            <circle cx="22.5" cy="8" r="2.5" />
            <path d="M17.5 26h10M15 30h15M22.5 15.5v5M20 18h5" fill="none" />
          </>
        )}
        {piece.type === "q" && (
          <>
            <circle cx="6" cy="12" r="2.2" />
            <circle cx="14" cy="9" r="2.2" />
            <circle cx="22.5" cy="8" r="2.2" />
            <circle cx="31" cy="9" r="2.2" />
            <circle cx="39" cy="12" r="2.2" />
            <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" />
            <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
          </>
        )}
        {piece.type === "k" && (
          <>
            <path d="M22.5 11.63V6M20 8h5" fill="none" />
            <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" />
            <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" />
            <path d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0" fill="none" />
          </>
        )}
      </g>
    </svg>
  );
}

export function ChessGame(session: GameSessionProps) {
  const def = getGameById("chess")!;
  const game = useTurnGame("chess", chessEngine, session);
  const state = game.state;

  const hostColor: Color = state?.hostColor ?? "w";
  const guestColor: Color = hostColor === "w" ? "b" : "w";
  const myColor: Color = session.role === "host" ? hostColor : guestColor;
  const flipped = myColor === "b";
  const isMyTurn = !!state && state.status === "play" && state.turn === myColor;

  const [selected, setSelected] = useState<number | null>(null);

  const legalMoves = useMemo(() => {
    if (!state || !isMyTurn) return [];
    return getLegalMoves(state.board, state.turn, state.castling, state.enPassant);
  }, [isMyTurn, state]);

  const targetsForSelected = useMemo(() => {
    if (selected === null) return new Set<number>();
    return new Set(legalMoves.filter((m) => m.from === selected).map((m) => m.to));
  }, [legalMoves, selected]);

  const prevMoves = useRef(0);
  useEffect(() => {
    if (!state) return;
    if (state.moveCount > prevMoves.current) {
      playGameSound(state.lastWasCapture ? "chessCapture" : "chessMove");
    }
    prevMoves.current = state.moveCount;
  }, [state]);

  const onSquareClick = (sq: number) => {
    if (!state || !isMyTurn) return;
    if (selected !== null && targetsForSelected.has(sq)) {
      game.dispatch({ type: "move", from: selected, to: sq, promotion: "q" });
      setSelected(null);
      return;
    }
    const piece = state.board[sq];
    if (piece && piece.color === myColor) {
      setSelected(selected === sq ? null : sq);
      playGameSound("click");
    } else {
      setSelected(null);
    }
  };

  const displaySquares = useMemo(() => {
    const arr = Array.from({ length: 64 }, (_, i) => i);
    return flipped ? arr.reverse() : arr;
  }, [flipped]);

  return (
    <GameFrame
      def={def}
      connected={session.connected}
      difficulty={session.difficulty}
      onDifficultyChange={session.onDifficultyChange}
      onExit={session.onExit}
      onRestart={() => {
        setSelected(null);
        game.restart();
      }}
      result={game.result}
      myRematch={game.myRematch}
      friendRematch={game.friendRematch}
      onRematch={game.requestRematch}
      scoreSlot={
        <div className="flex items-center gap-1.5">
          <ScorePill
            name={game.hostName}
            score={hostColor === "w" ? "Beyaz" : "Siyah"}
            active={state?.turn === hostColor && state.status === "play"}
            accent={hostColor === "w" ? "#e6e8eb" : "#0a84ff"}
          />
          <ScorePill
            name={game.guestName}
            score={guestColor === "w" ? "Beyaz" : "Siyah"}
            active={state?.turn === guestColor && state.status === "play"}
            accent={guestColor === "w" ? "#e6e8eb" : "#0a84ff"}
            isAi={!session.connected}
          />
        </div>
      }
      floatingNotice={
        state?.inCheck && state.status === "play"
          ? "Şah!"
          : state && state.moveCount === 0
            ? myColor === "w"
              ? "Beyaz taşlar sende — ilk hamle senin"
              : "Siyah taşlar sende — Beyaz başlıyor"
            : null
      }
      statusSlot={null}
    >
      {!state ? (
        <div className="flex items-center gap-2 text-sm text-muted">
          <Spinner className="size-4 animate-spin" /> Satranç tahtası kuruluyor…
        </div>
      ) : (
        <div className="flex w-full max-w-[490px] flex-col gap-2">
          {/* Top Captured Bar */}
          <div className="flex h-6 items-center justify-between px-1 text-xs text-muted">
            <span>{session.role === "host" ? game.guestName : game.hostName}</span>
            <span className="tracking-wider text-fg/75">
              {(myColor === "w" ? state.capturedByBlack : state.capturedByWhite)
                .map((t) => PIECE_GLYPH[myColor][t])
                .join(" ")}
            </span>
          </div>

          {/* Classic Slate-Wood Chessboard (soft 4px radius) */}
          <div className="overflow-hidden rounded-[4px] border border-line bg-surface p-1.5 shadow-float">
            <div className="grid aspect-square w-full grid-cols-8 overflow-hidden rounded-[2px]">
              {displaySquares.map((sq) => {
                const r = Math.floor(sq / 8);
                const c = sq % 8;
                const isLight = (r + c) % 2 === 0;
                const piece = state.board[sq];
                const isSelected = selected === sq;
                const isTarget = targetsForSelected.has(sq);
                const isLast = state.lastMove?.from === sq || state.lastMove?.to === sq;
                const isKingCheck = state.inCheck && piece?.type === "k" && piece.color === state.turn;

                return (
                  <button
                    key={sq}
                    type="button"
                    onClick={() => onSquareClick(sq)}
                    className={cn(
                      "relative flex aspect-square items-center justify-center transition-colors",
                      isMyTurn && (piece?.color === myColor || isTarget) ? "cursor-pointer" : "cursor-default",
                      isLight ? "bg-[#3b4454]" : "bg-[#1e242e]",
                      isLast && (isLight ? "bg-[#465b73]" : "bg-[#24364a]"),
                      isSelected && "bg-accent/45",
                      isKingCheck && "bg-danger/45",
                    )}
                  >
                    {piece && <ChessPieceIcon piece={piece} />}

                    {/* Legal Move Indicator */}
                    {isTarget && !piece && (
                      <span className="pointer-events-none size-2.5 rounded-full bg-white/45" />
                    )}
                    {isTarget && piece && (
                      <span className="pointer-events-none absolute inset-1 rounded-full border-2 border-white/55" />
                    )}

                    {/* Subtle Coordinates on outer rim */}
                    {((!flipped && c === 0) || (flipped && c === 7)) && (
                      <span className="pointer-events-none absolute top-0.5 left-1 text-[9px] font-medium text-white/35">
                        {8 - r}
                      </span>
                    )}
                    {((!flipped && r === 7) || (flipped && r === 0)) && (
                      <span className="pointer-events-none absolute right-1 bottom-0.5 text-[9px] font-medium text-white/35">
                        {FILES[c]}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom Captured Bar */}
          <div className="flex h-6 items-center justify-between px-1 text-xs text-muted">
            <span>{session.myName} (Sen)</span>
            <span className="tracking-wider text-fg/75">
              {(myColor === "w" ? state.capturedByWhite : state.capturedByBlack)
                .map((t) => PIECE_GLYPH[myColor === "w" ? "b" : "w"][t])
                .join(" ")}
            </span>
          </div>
        </div>
      )}
    </GameFrame>
  );
}
