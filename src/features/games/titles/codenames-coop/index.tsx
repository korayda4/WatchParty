"use client";

import { motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { cn } from "@/core/lib/cn";
import { Button } from "@/core/ui/button";
import { Input } from "@/core/ui/input";
import { Check, Sparkle, Spinner } from "@/core/ui/icons";
import { GameFrame, ScorePill } from "../../components/game-frame";
import type { GameSessionProps } from "../../contracts";
import { getGameById } from "../../registry";
import { playGameSound } from "../../sound";
import { useTurnGame } from "../../use-turn-game";
import {
  codenamesEngine,
  MAX_WORDLE_TRIES,
  trUpper,
  type LetterMark,
  type WordGameMode,
} from "./engine";

const TR_ROWS = [
  ["E", "R", "T", "Y", "U", "I", "O", "P", "Ğ", "Ü"],
  ["A", "S", "D", "F", "G", "H", "J", "K", "L", "Ş", "İ"],
  ["Z", "C", "V", "B", "N", "M", "Ö", "Ç"],
];

function tileTone(mark?: LetterMark): string {
  if (mark === "green") return "border-success/75 bg-success/25 text-white";
  if (mark === "yellow") return "border-warning/75 bg-warning/25 text-white";
  if (mark === "red") return "border-danger/65 bg-danger/22 text-white/90";
  return "border-line bg-surface-2/85 text-fg";
}

export function CodenamesCoopGame(session: GameSessionProps) {
  const def = getGameById("codenames-coop")!;
  const game = useTurnGame("codenames-coop", codenamesEngine, session);
  const state = game.state;

  // Wordle typing buffer
  const [typed, setTyped] = useState("");
  // Chain guess input
  const [chainInput, setChainInput] = useState("");
  // Optional Custom Chain Creator drawer
  const [customOpen, setCustomOpen] = useState(false);
  const [customWords, setCustomWords] = useState(["", "", "", "", ""]);

  const isMyWordleTurn =
    !!state && state.mode === "wordle" && !state.winner && (!session.connected || state.wordleTurn === session.role);
  const isMyChainTurn =
    !!state && state.mode === "chain" && !state.winner && (!session.connected || state.chainTurn === session.role);

  const prevMsg = useRef<string | null>(null);
  useEffect(() => {
    if (!state || state.lastMessage === prevMsg.current) return;
    prevMsg.current = state.lastMessage;
    if (state.lastMessage.includes("Doğru") || state.lastMessage.includes("buldunuz")) playGameSound("match");
    else if (state.lastMessage.includes("değil") || state.lastMessage.includes("doldu")) playGameSound("error");
  }, [state]);

  // Compute keyboard letter states from all submitted Wordle rows
  const keyMarks = useMemo(() => {
    const map = new Map<string, LetterMark>();
    if (!state) return map;
    const rank: Record<LetterMark, number> = { red: 1, yellow: 2, green: 3 };
    for (const row of state.wordleGuesses) {
      const chars = [...row.word];
      chars.forEach((ch, idx) => {
        const m = row.marks[idx];
        const prev = map.get(ch);
        if (!prev || rank[m] > rank[prev]) map.set(ch, m);
      });
    }
    return map;
  }, [state]);

  const submitWordle = useCallback(() => {
    if (!state || !isMyWordleTurn) return;
    const clean = trUpper(typed);
    if ([...clean].length !== state.wordleLength) return;
    playGameSound("click");
    game.dispatch({ type: "wordle-guess", word: clean });
    setTyped("");
  }, [game, isMyWordleTurn, state, typed]);

  const handleKeyPress = useCallback(
    (ch: string) => {
      if (!state || !isMyWordleTurn) return;
      if (ch === "ENTER") {
        submitWordle();
        return;
      }
      if (ch === "BACK") {
        setTyped((prev) => [...prev].slice(0, -1).join(""));
        return;
      }
      const upper = trUpper(ch);
      if (!upper) return;
      setTyped((prev) => {
        const arr = [...prev];
        if (arr.length >= state.wordleLength) return prev;
        return prev + upper;
      });
    },
    [isMyWordleTurn, state, submitWordle],
  );

  // Physical keyboard support for Wordle mode
  useEffect(() => {
    if (!state || state.mode !== "wordle" || !isMyWordleTurn) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "Enter") {
        e.preventDefault();
        handleKeyPress("ENTER");
      } else if (e.key === "Backspace") {
        e.preventDefault();
        handleKeyPress("BACK");
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        handleKeyPress(e.key);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleKeyPress, isMyWordleTurn, state]);

  const submitChainGuess = (e: FormEvent) => {
    e.preventDefault();
    if (!isMyChainTurn || chainInput.trim().length < 2) return;
    playGameSound("click");
    game.dispatch({ type: "chain-guess", word: chainInput });
    setChainInput("");
  };

  const submitCustomChain = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = customWords.map(trUpper);
    if (cleaned.some((w) => w.length < 2)) return;
    playGameSound("score");
    game.dispatch({ type: "set-custom-chain", words: cleaned });
    setCustomOpen(false);
    setCustomWords(["", "", "", "", ""]);
  };

  const switchMode = (mode: WordGameMode) => {
    playGameSound("click");
    setTyped("");
    setChainInput("");
    setCustomOpen(false);
    game.dispatch({ type: "set-mode", mode });
  };

  return (
    <GameFrame
      def={def}
      connected={session.connected}
      difficulty={session.difficulty}
      onDifficultyChange={session.onDifficultyChange}
      onExit={session.onExit}
      onRestart={() => {
        setTyped("");
        setChainInput("");
        game.restart();
      }}
      result={game.result}
      myRematch={game.myRematch}
      friendRematch={game.friendRematch}
      onRematch={game.requestRematch}
      floatingNotice={state?.lastMessage}
      scoreSlot={
        state &&
        (state.mode === "wordle" ? (
          <ScorePill
            name="Deneme"
            score={`${state.wordleGuesses.length}/${MAX_WORDLE_TRIES}`}
            active={!state.winner}
            accent="#30d158"
            isTeam
          />
        ) : (
          <div className="flex items-center gap-1.5">
            <ScorePill
              name={game.hostName}
              score={state.chainScoreHost}
              active={state.chainTurn === "host" && !state.winner}
              accent="#0a84ff"
            />
            {session.connected && (
              <ScorePill
                name={game.guestName}
                score={state.chainScoreGuest}
                active={state.chainTurn === "guest" && !state.winner}
                accent="#30d158"
              />
            )}
          </div>
        ))
      }
      statusSlot={
        state && (
          <div className="inline-flex items-center gap-0.5 rounded-md border border-line bg-surface-2 p-0.5">
            {(
              [
                { id: "wordle", label: "5 Deneme" },
                { id: "chain", label: "Zincir 5" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => switchMode(m.id)}
                className={cn(
                  "h-7 cursor-pointer rounded-[4px] px-2.5 text-xs font-medium transition-colors",
                  state.mode === m.id ? "bg-surface-3 text-fg" : "text-muted hover:text-fg",
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        )
      }
    >
      {!state ? (
        <div className="flex items-center gap-2 text-sm text-muted">
          <Spinner className="size-4 animate-spin" /> Kelime oyunu hazırlanıyor…
        </div>
      ) : state.mode === "wordle" ? (
        /* ---------------- MODE 1: VIRAL 5-ATTEMPT TURKISH WORD GUESS ---------------- */
        <div className="flex w-full max-w-md flex-col items-center gap-4">
          {/* 5 Vertical Rows */}
          <div className="flex flex-col gap-1.5">
            {Array.from({ length: MAX_WORDLE_TRIES }).map((_, rowIdx) => {
              const submitted = state.wordleGuesses[rowIdx];
              const isCurrentRow = !submitted && rowIdx === state.wordleGuesses.length && !state.winner;
              const letters = submitted
                ? [...submitted.word]
                : isCurrentRow
                  ? [...typed]
                  : [];

              return (
                <div key={rowIdx} className="flex gap-1.5">
                  {Array.from({ length: state.wordleLength }).map((__, colIdx) => {
                    const ch = letters[colIdx] ?? "";
                    const mark = submitted?.marks[colIdx];
                    return (
                      <motion.div
                        key={colIdx}
                        initial={submitted ? { rotateX: -75, opacity: 0.5 } : false}
                        animate={{ rotateX: 0, opacity: 1 }}
                        transition={{ delay: submitted ? colIdx * 0.06 : 0, duration: 0.22 }}
                        className={cn(
                          "flex size-12 items-center justify-center rounded-[4px] border text-xl font-bold tracking-wide select-none sm:size-13",
                          submitted
                            ? tileTone(mark)
                            : ch
                              ? "border-fg/35 bg-surface-3 text-fg"
                              : "border-line bg-surface-2/60 text-muted",
                        )}
                      >
                        {ch}
                      </motion.div>
                    );
                  })}
                </div>
              );
            })}
          </div>

          {/* Turn Hint */}
          <p className="text-xs text-muted">
            {isMyWordleTurn
              ? `${state.wordleLength} harfli tahminini yaz ve Enter'a bas`
              : `${state.wordleTurn === "host" ? game.hostName : game.guestName} tahmin yazıyor…`}
          </p>

          {/* Compact Modern Turkish Keyboard */}
          <div className="flex w-full flex-col items-center gap-1.5">
            {TR_ROWS.map((row, rIdx) => (
              <div key={rIdx} className="flex w-full justify-center gap-1">
                {rIdx === 2 && (
                  <button
                    type="button"
                    disabled={!isMyWordleTurn || [...typed].length !== state.wordleLength}
                    onClick={submitWordle}
                    className="h-9 cursor-pointer rounded-[4px] border border-line bg-fg px-2.5 text-[11px] font-semibold text-bg disabled:cursor-default disabled:opacity-35"
                  >
                    GÖNDER
                  </button>
                )}
                {row.map((key) => {
                  const mark = keyMarks.get(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={!isMyWordleTurn}
                      onClick={() => handleKeyPress(key)}
                      className={cn(
                        "flex h-9 min-w-7 flex-1 max-w-9 cursor-pointer items-center justify-center rounded-[4px] border text-xs font-semibold transition-colors disabled:cursor-default",
                        mark ? tileTone(mark) : "border-line bg-surface-2 text-fg hover:bg-surface-3",
                      )}
                    >
                      {key}
                    </button>
                  );
                })}
                {rIdx === 2 && (
                  <button
                    type="button"
                    disabled={!isMyWordleTurn || typed.length === 0}
                    onClick={() => handleKeyPress("BACK")}
                    className="h-9 cursor-pointer rounded-[4px] border border-line bg-surface-2 px-2.5 text-xs font-semibold text-fg hover:bg-surface-3 disabled:opacity-40"
                  >
                    ⌫
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* ---------------- MODE 2: 5-INITIAL CONNECTED WORD CHAIN ---------------- */
        <div className="flex w-full max-w-xl flex-col items-center gap-4">
          {/* 5 Initial Letters Strip (e.g., U · P · K · C · K) */}
          <div className="flex items-center gap-2">
            {state.chainSlots.map((slot, i) => {
              const isCurrent = i === state.chainRevealedCount && !state.winner;
              return (
                <div
                  key={i}
                  className={cn(
                    "flex size-10 items-center justify-center rounded-[4px] border text-base font-bold transition-all",
                    slot.revealed
                      ? "border-success/65 bg-success/20 text-success"
                      : isCurrent
                        ? "border-accent bg-accent/20 text-fg ring-1 ring-accent/50"
                        : "border-line bg-surface-2 text-muted",
                  )}
                >
                  {slot.initial}
                </div>
              );
            })}
          </div>

          {/* 5 Connected Word Ladder */}
          <div className="flex w-full flex-col gap-1.5">
            {state.chainSlots.map((slot, i) => {
              const isCurrent = i === state.chainRevealedCount && !state.winner;
              return (
                <div
                  key={i}
                  className={cn(
                    "flex h-11 items-center justify-between rounded-[4px] border px-3.5 transition-colors",
                    slot.revealed
                      ? "border-success/40 bg-success/12 text-fg"
                      : isCurrent
                        ? "border-fg/30 bg-surface-3 text-fg"
                        : "border-line bg-surface-2/60 text-muted",
                  )}
                >
                  <span className="flex items-center gap-2.5 text-sm font-semibold tracking-wider">
                    <span className="text-[11px] font-medium text-subtle tabular-nums">{i + 1}.</span>
                    {slot.revealed ? (
                      <span className="text-fg">{slot.word}</span>
                    ) : isCurrent ? (
                      <span>
                        <span className="text-accent">{slot.hintPrefix}</span>
                        <span className="tracking-[0.22em] text-subtle">
                          {"_".repeat(Math.max(0, slot.length - [...slot.hintPrefix].length))}
                        </span>
                      </span>
                    ) : (
                      <span>
                        <span>{slot.initial}</span>
                        <span className="tracking-[0.22em] text-subtle/60">{"_".repeat(Math.max(0, slot.length - 1))}</span>
                      </span>
                    )}
                  </span>
                  <span className="text-[11px] text-subtle tabular-nums">
                    {slot.revealed ? <Check weight="bold" className="size-4 text-success" /> : `${slot.length} harf`}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Guess Input Bar or Custom Chain Builder */}
          {!customOpen ? (
            <div className="flex w-full flex-col gap-2">
              <form onSubmit={submitChainGuess} className="flex items-center gap-2">
                <Input
                  value={chainInput}
                  disabled={!isMyChainTurn}
                  onChange={(e) => setChainInput(e.target.value)}
                  placeholder={
                    isMyChainTurn
                      ? `${state.chainRevealedCount + 1}. kelimeyi tahmin et (${state.chainSlots[state.chainRevealedCount]?.hintPrefix ?? ""}…)`
                      : `${state.chainTurn === "host" ? game.hostName : game.guestName} düşünüyor…`
                  }
                  className="flex-1 uppercase"
                />
                <Button type="submit" variant="primary" size="md" disabled={!isMyChainTurn || chainInput.trim().length < 2}>
                  Tahmin Et
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  disabled={!isMyChainTurn}
                  onClick={() => {
                    playGameSound("click");
                    game.dispatch({ type: "chain-hint" });
                  }}
                  title="Harf ipucu aç"
                >
                  <Sparkle /> İpucu
                </Button>
              </form>
              <div className="flex justify-end">
                <Button variant="ghost" size="sm" onClick={() => setCustomOpen(true)}>
                  Kendi 5&apos;li zincirini yaz
                </Button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={submitCustomChain}
              className="flex w-full flex-col gap-2 rounded-[4px] border border-line bg-surface p-3"
            >
              <p className="text-xs font-medium text-fg">Birbiriyle bağlantılı 5 kelime yaz (örn. UÇAK → PİLOT → KASK → CAM → KIRIK):</p>
              <div className="grid grid-cols-5 gap-1.5">
                {customWords.map((w, idx) => (
                  <Input
                    key={idx}
                    value={w}
                    onChange={(e) => {
                      const next = customWords.slice();
                      next[idx] = e.target.value;
                      setCustomWords(next);
                    }}
                    placeholder={`${idx + 1}. kelime`}
                    className="uppercase"
                  />
                ))}
              </div>
              <div className="flex justify-end gap-1.5">
                <Button variant="ghost" size="sm" onClick={() => setCustomOpen(false)}>
                  Vazgeç
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={customWords.some((w) => trUpper(w).length < 2)}
                >
                  Zinciri Başlat
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </GameFrame>
  );
}
