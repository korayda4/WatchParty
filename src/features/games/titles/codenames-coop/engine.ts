import type { GameActor, MatchResult, TurnContext, TurnGameEngine } from "../../contracts";

export type WordGameMode = "wordle" | "chain";
export type LetterMark = "green" | "yellow" | "red";

/** Curated crisp 4 & 5-letter Turkish words for the 5-attempt Wordle mode. */
export const WORDLE_BANK: string[] = [
  "UÇAK", "KALE", "MASA", "KAPI", "GÖLGE", "DENİZ", "GÜNEŞ", "PİLOT",
  "ROKET", "KAHVE", "ORMAN", "SAHNE", "MÜZİK", "GİTAR", "TREN", "GEMİ",
  "KEDİ", "FİLM", "AYNA", "SAAT", "KÖPRÜ", "BÜYÜ", "ŞİFRE", "KİLİT",
  "BULUT", "YAĞMUR", "DALGA", "YILDIZ", "ÇİÇEK", "ELMAS", "ALTIN", "KİTAP",
  "KALEM", "MASKE", "ÇADIR", "KARTAL", "BAHÇE", "LIMAN", "KULE", "KASK",
  "CAMI", "KUPA", "OYUN", "SEVGİ", "RÜYA", "ATEŞ", "KARGO", "FENER",
  "ZİNCİR", "HARİTA", "PUSULA", "VOLKAN", "ŞİMŞEK", "KUMSAL", "GÖKYÜZÜ",
].filter((w) => w.length === 4 || w.length === 5);

/** Curated 5-word Turkish semantic chains (each word flows naturally into the next!). */
export const CHAIN_BANK: [string, string, string, string, string][] = [
  ["UÇAK", "PİLOT", "KASK", "CAM", "KIRIK"],
  ["KAHVE", "FİNCAN", "TABAK", "KAŞIK", "ÇORBA"],
  ["DENİZ", "GEMİ", "KAPTAN", "DÜMEN", "PUSULA"],
  ["ORMAN", "AĞAÇ", "YAPRAK", "RÜZGAR", "YAĞMUR"],
  ["FİLM", "SAHNE", "OYUNCU", "ÖDÜL", "KUPA"],
  ["FUTBOL", "KALECİ", "ELDİVEN", "PARMAK", "YÜZÜK"],
  ["GECE", "YILDIZ", "UZAY", "ROKET", "MARS"],
  ["OKUL", "SINIF", "TAHTA", "TEBEŞİR", "BEYAZ"],
  ["MUTFAK", "OCAK", "ATEŞ", "DUMAN", "BULUT"],
  ["KALE", "KRAL", "TAÇ", "ALTIN", "HAZİNE"],
  ["MÜZİK", "GİTAR", "TEL", "SES", "KONSER"],
  ["KIŞ", "KAR", "KIZAK", "DAĞ", "ZİRVE"],
  ["SABAH", "ALARM", "SAAT", "ZAMAN", "KUM"],
  ["KÖPRÜ", "NEHİR", "BALIK", "OLTA", "İP"],
  ["KİTAP", "SAYFA", "YAZI", "KALEM", "DEFTER"],
  ["ARABA", "LASTİK", "YOL", "HARİTA", "ŞEHİR"],
];

export const MAX_WORDLE_TRIES = 5;

export function trUpper(s: string): string {
  return s.trim().toLocaleUpperCase("tr-TR").replace(/[^A-ZÇĞİÖŞÜ]/g, "");
}

/** Exact Wordle coloring: green = right spot, yellow = in word wrong spot, red = absent. */
export function scoreWordleGuess(secret: string, guess: string): LetterMark[] {
  const sArr = [...secret];
  const gArr = [...guess];
  const marks: LetterMark[] = Array<LetterMark>(sArr.length).fill("red");
  const pool: (string | null)[] = [...sArr];

  for (let i = 0; i < gArr.length; i++) {
    if (gArr[i] === sArr[i]) {
      marks[i] = "green";
      pool[i] = null;
    }
  }
  for (let i = 0; i < gArr.length; i++) {
    if (marks[i] === "green") continue;
    const idx = pool.indexOf(gArr[i]);
    if (idx >= 0) {
      marks[i] = "yellow";
      pool[idx] = null;
    }
  }
  return marks;
}

export type WordleGuessRow = {
  word: string;
  marks: LetterMark[];
  by: "host" | "guest";
};

export type CodenamesState = {
  matchId: string;
  mode: WordGameMode;
  // ---- Mode 1: Viral 5-Attempt Word Guess ----
  wordleSecret: string;
  wordleGuesses: WordleGuessRow[];
  wordleTurn: "host" | "guest";
  // ---- Mode 2: 5 Initials & Connected 5-Word Chain ----
  chainWords: [string, string, string, string, string];
  chainRevealedCount: number; // starts at 1 (anchor word visible, e.g., UÇAK -> find PİLOT -> KASK -> CAM -> KIRIK)
  chainHintLetters: number; // extra letters revealed on current target word if stuck
  chainTurn: "host" | "guest";
  chainScoreHost: number;
  chainScoreGuest: number;
  chainMissStreak: number;
  chainSetter: "host" | "guest" | null; // if a player created a custom chain
  lastMessage: string;
  winner: "host" | "guest" | "team" | "ai" | "draw" | null;
};

export type CodenamesView = Omit<CodenamesState, "wordleSecret" | "chainWords"> & {
  wordleLength: number;
  wordleSecret: string | null; // masked until game over!
  /** Shows full words for revealed slots, and only initial + hint letters for unrevealed slots. */
  chainSlots: {
    initial: string;
    length: number;
    revealed: boolean;
    word: string | null;
    hintPrefix: string;
  }[];
};

export type CodenamesAction =
  | { type: "set-mode"; mode: WordGameMode }
  | { type: "wordle-guess"; word: string }
  | { type: "chain-guess"; word: string }
  | { type: "chain-hint" }
  | { type: "set-custom-chain"; words: string[] };

function pickWordle(): string {
  return WORDLE_BANK[Math.floor(Math.random() * WORDLE_BANK.length)];
}

function pickChain(): [string, string, string, string, string] {
  return CHAIN_BANK[Math.floor(Math.random() * CHAIN_BANK.length)];
}

function createModeState(matchId: string, mode: WordGameMode): CodenamesState {
  const secret = pickWordle();
  const chain = pickChain();
  return {
    matchId,
    mode,
    wordleSecret: secret,
    wordleGuesses: [],
    wordleTurn: "host",
    chainWords: chain,
    chainRevealedCount: 1,
    chainHintLetters: 1,
    chainTurn: "host",
    chainScoreHost: 0,
    chainScoreGuest: 0,
    chainMissStreak: 0,
    chainSetter: null,
    lastMessage:
      mode === "wordle"
        ? `${secret.length} harfli gizli kelimeyi 5 denemede bul!`
        : `"${chain[0]}" kelimesinden sıradaki bağlantılı kelimeyi bul!`,
    winner: null,
  };
}

function project(state: CodenamesState): CodenamesView {
  const over = state.winner !== null;
  const chainSlots = state.chainWords.map((w, idx) => {
    const revealed = over || idx < state.chainRevealedCount;
    const isCurrent = idx === state.chainRevealedCount;
    const chars = [...w];
    const hintLen = isCurrent ? Math.min(chars.length - 1, Math.max(1, state.chainHintLetters)) : 1;
    return {
      initial: chars[0] ?? "?",
      length: chars.length,
      revealed,
      word: revealed ? w : null,
      hintPrefix: chars.slice(0, hintLen).join(""),
    };
  });

  return {
    matchId: state.matchId,
    mode: state.mode,
    wordleLength: [...state.wordleSecret].length,
    wordleSecret: over ? state.wordleSecret : null,
    wordleGuesses: state.wordleGuesses,
    wordleTurn: state.wordleTurn,
    chainSlots,
    chainRevealedCount: state.chainRevealedCount,
    chainHintLetters: state.chainHintLetters,
    chainTurn: state.chainTurn,
    chainScoreHost: state.chainScoreHost,
    chainScoreGuest: state.chainScoreGuest,
    chainMissStreak: state.chainMissStreak,
    chainSetter: state.chainSetter,
    lastMessage: state.lastMessage,
    winner: state.winner,
  };
}

export const codenamesEngine: TurnGameEngine<CodenamesState, CodenamesAction, CodenamesView> = {
  createInitial: (ctx: TurnContext) => createModeState(`wd-${ctx.matchSeq}-${Date.now()}`, "wordle"),

  reduce: (state, action, actor: GameActor, ctx) => {
    if (actor === "ai") return state;
    const side: "host" | "guest" = actor === "host" ? "host" : "guest";
    const other: "host" | "guest" = side === "host" ? "guest" : "host";

    if (action.type === "set-mode") {
      return createModeState(`wd-${action.mode}-${Date.now()}`, action.mode);
    }

    if (action.type === "set-custom-chain") {
      const cleaned = action.words.map(trUpper);
      if (cleaned.length !== 5 || cleaned.some((w) => w.length < 2 || w.length > 12)) return state;
      const tuple = cleaned as [string, string, string, string, string];
      return {
        ...createModeState(`wd-custom-${Date.now()}`, "chain"),
        chainWords: tuple,
        chainTurn: ctx.connected ? other : "host",
        chainSetter: side,
        lastMessage: `Özel zincir hazır! "${tuple[0]}" ile başlayan 5 kelimeyi çöz!`,
      };
    }

    if (state.winner) return state;

    // ---- MODE 1: 5-Attempt Wordle ----
    if (action.type === "wordle-guess" && state.mode === "wordle") {
      if (ctx.connected && state.wordleTurn !== side) return state;
      const guess = trUpper(action.word);
      const targetLen = [...state.wordleSecret].length;
      if ([...guess].length !== targetLen) return state;
      if (state.wordleGuesses.length >= MAX_WORDLE_TRIES) return state;

      const marks = scoreWordleGuess(state.wordleSecret, guess);
      const guesses: WordleGuessRow[] = [...state.wordleGuesses, { word: guess, marks, by: side }];
      const solved = marks.every((m) => m === "green");

      if (solved) {
        return {
          ...state,
          wordleGuesses: guesses,
          winner: "team",
          lastMessage: `"${state.wordleSecret}" kelimesini ${guesses.length}. denemede buldunuz!`,
        };
      }
      if (guesses.length >= MAX_WORDLE_TRIES) {
        return {
          ...state,
          wordleGuesses: guesses,
          winner: "ai",
          lastMessage: `5 deneme doldu! Gizli kelime: ${state.wordleSecret}`,
        };
      }

      return {
        ...state,
        wordleGuesses: guesses,
        wordleTurn: ctx.connected ? other : "host",
        lastMessage: `${MAX_WORDLE_TRIES - guesses.length} deneme hakkı kaldı.`,
      };
    }

    // ---- MODE 2: 5-Initial Word Chain ----
    if (action.type === "chain-hint" && state.mode === "chain") {
      const target = state.chainWords[state.chainRevealedCount];
      if (!target) return state;
      const nextHint = Math.min([...target].length - 1, state.chainHintLetters + 1);
      return {
        ...state,
        chainHintLetters: nextHint,
        lastMessage: "Bir harf ipucu açıldı!",
      };
    }

    if (action.type === "chain-guess" && state.mode === "chain") {
      if (ctx.connected && state.chainTurn !== side) return state;
      const target = state.chainWords[state.chainRevealedCount];
      if (!target) return state;
      const guess = trUpper(action.word);
      if (guess.length < 2) return state;

      if (guess === target) {
        const nextRev = state.chainRevealedCount + 1;
        const scoreHost = state.chainScoreHost + (side === "host" ? 1 : 0);
        const scoreGuest = state.chainScoreGuest + (side === "guest" ? 1 : 0);
        const done = nextRev >= 5;
        let winner: CodenamesState["winner"] = null;
        if (done) {
          if (!ctx.connected || state.chainSetter !== null) winner = "team";
          else if (scoreHost > scoreGuest) winner = "host";
          else if (scoreGuest > scoreHost) winner = "guest";
          else winner = "draw";
        }
        return {
          ...state,
          chainRevealedCount: nextRev,
          chainHintLetters: 1,
          chainMissStreak: 0,
          chainScoreHost: scoreHost,
          chainScoreGuest: scoreGuest,
          winner,
          lastMessage: done
            ? "Tüm 5 kelimelik zincir tamamlandı!"
            : `Doğru! "${target}" bulundu — sıradaki kelimeye geç!`,
        };
      }

      // Wrong guess -> turn passes to the other player!
      const nextMiss = state.chainMissStreak + 1;
      const autoHint = nextMiss >= 2 ? Math.min([...target].length - 1, state.chainHintLetters + 1) : state.chainHintLetters;
      return {
        ...state,
        chainTurn: ctx.connected && !state.chainSetter ? other : state.chainTurn,
        chainMissStreak: nextMiss >= 2 ? 0 : nextMiss,
        chainHintLetters: autoHint,
        lastMessage: `"${guess}" değil! ${ctx.connected && !state.chainSetter ? "Sıra diğer oyuncuya geçti." : "Tekrar dene!"}`,
      };
    }

    return state;
  },

  projectForHost: project,
  projectForGuest: project,

  getResult: (view, names): MatchResult | null => {
    if (!view.winner) return null;
    if (view.mode === "wordle") {
      const won = view.winner === "team";
      return {
        matchId: view.matchId,
        outcome: won ? "team" : "ai",
        title: won ? "Kelime Bulundu!" : "Deneme Hakkı Doldu",
        subtitle: `Gizli kelime: ${view.wordleSecret ?? ""}`,
        detail: `${view.wordleGuesses.length}/${MAX_WORDLE_TRIES} deneme`,
      };
    }
    if (view.winner === "draw") {
      return {
        matchId: view.matchId,
        outcome: "draw",
        title: "Zincir Tamamlandı · Berabere!",
        subtitle: `${names.hostName} ${view.chainScoreHost} – ${view.chainScoreGuest} ${names.guestName}`,
      };
    }
    if (view.winner === "team") {
      return {
        matchId: view.matchId,
        outcome: "team",
        title: "5'li Zincir Çözüldü!",
        subtitle: view.chainSlots.map((s) => s.word).join(" → "),
      };
    }
    const hostWon = view.winner === "host";
    return {
      matchId: view.matchId,
      outcome: view.winner,
      title: `${hostWon ? names.hostName : names.guestName} kazandı!`,
      subtitle: `Zincir Skoru: ${view.chainScoreHost} – ${view.chainScoreGuest}`,
      detail: view.chainSlots.map((s) => s.word).join(" → "),
    };
  },
};
