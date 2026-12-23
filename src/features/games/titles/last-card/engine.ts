import type { GameActor, GameDifficulty, MatchResult, TurnContext, TurnGameEngine } from "../../contracts";

export type CardColor = "red" | "blue" | "green" | "amber";
export type CardValue = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "skip" | "reverse" | "+2" | "wild" | "+4";

export type UnoCard = {
  id: number;
  color: CardColor | "wild";
  value: CardValue;
};

export const CARD_COLOR_HEX: Record<CardColor, string> = {
  red: "#ff453a",
  blue: "#0a84ff",
  green: "#30d158",
  amber: "#ff9f0a",
};

export const CARD_COLOR_LABEL: Record<CardColor, string> = {
  red: "Kırmızı",
  blue: "Mavi",
  green: "Yeşil",
  amber: "Sarı",
};

export type LastCardState = {
  matchId: string;
  deck: UnoCard[];
  discard: UnoCard[];
  activeColor: CardColor;
  hostHand: UnoCard[];
  guestHand: UnoCard[];
  turn: "host" | "guest";
  pendingDraw: number;
  lastEvent: string;
  winner: "host" | "guest" | null;
};

/** Secret-safe view so neither player can see the opponent's cards. */
export type LastCardView = {
  matchId: string;
  topCard: UnoCard;
  /** Last up to 4 cards on the discard pile so cards stack visibly underneath. */
  recentDiscard: UnoCard[];
  activeColor: CardColor;
  deckCount: number;
  myHand: UnoCard[];
  enemyCount: number;
  isMyTurn: boolean;
  turn: "host" | "guest";
  pendingDraw: number;
  lastEvent: string;
  winner: "host" | "guest" | null;
};

export type LastCardAction =
  | { type: "play"; cardId: number; chosenColor?: CardColor }
  | { type: "draw" };

const COLORS: CardColor[] = ["red", "blue", "green", "amber"];

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function buildDeck(): UnoCard[] {
  const deck: UnoCard[] = [];
  let id = 1;
  for (const color of COLORS) {
    deck.push({ id: id++, color, value: "0" });
    const vals: CardValue[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "skip", "reverse", "+2"];
    for (const value of vals) {
      deck.push({ id: id++, color, value });
      deck.push({ id: id++, color, value });
    }
  }
  for (let i = 0; i < 4; i++) {
    deck.push({ id: id++, color: "wild", value: "wild" });
    deck.push({ id: id++, color: "wild", value: "+4" });
  }
  return shuffle(deck);
}

export function canPlayCard(card: UnoCard, top: UnoCard, activeColor: CardColor, pendingDraw: number): boolean {
  if (pendingDraw > 0) {
    // Allow stacking +2 on +2, or +4 on +4/+2
    return card.value === "+4" || (top.value === "+2" && card.value === "+2");
  }
  if (card.color === "wild") return true;
  return card.color === activeColor || card.value === top.value;
}

function drawFromDeck(deck: UnoCard[], discard: UnoCard[], count: number): { drawn: UnoCard[]; deck: UnoCard[]; discard: UnoCard[] } {
  let d = deck.slice();
  let dis = discard.slice();
  const drawn: UnoCard[] = [];
  for (let i = 0; i < count; i++) {
    if (d.length === 0) {
      if (dis.length <= 1) break;
      const top = dis[dis.length - 1];
      d = shuffle(dis.slice(0, -1));
      dis = [top];
    }
    const card = d.pop();
    if (card) drawn.push(card);
  }
  return { drawn, deck: d, discard: dis };
}

function dominantColor(hand: UnoCard[]): CardColor {
  const score: Record<CardColor, number> = { red: 0, blue: 0, green: 0, amber: 0 };
  for (const c of hand) {
    if (c.color === "wild") continue;
    // Weight action cards slightly higher so AI chains combos in its chosen color
    score[c.color] += c.value === "+2" || c.value === "skip" || c.value === "reverse" ? 1.5 : 1;
  }
  return COLORS.reduce((best, c) => (score[c] > score[best] ? c : best), "blue");
}

function chooseAiAction(state: LastCardState, difficulty: GameDifficulty): LastCardAction {
  const top = state.discard[state.discard.length - 1];
  const playable = state.guestHand.filter((c) => canPlayCard(c, top, state.activeColor, state.pendingDraw));
  if (playable.length === 0) return { type: "draw" };

  if (difficulty === "easy") {
    const pick = playable[Math.floor(Math.random() * playable.length)];
    return {
      type: "play",
      cardId: pick.id,
      chosenColor: pick.color === "wild" ? COLORS[Math.floor(Math.random() * 4)] : undefined,
    };
  }

  const oppDanger = state.hostHand.length <= 2;
  const myDomColor = dominantColor(state.guestHand);
  const scoreCard = (c: UnoCard) => {
    const remaining = state.guestHand.filter((h) => h.id !== c.id);
    // Winning move always takes absolute priority
    if (remaining.length === 0) return 1000;
    let sc = 0;
    if (c.value === "+4") sc = oppDanger ? 140 : difficulty === "hard" ? 10 : 25;
    else if (c.value === "+2") sc = oppDanger ? 120 : 62;
    else if (c.value === "skip" || c.value === "reverse") {
      // Extra turn! Even better when AI has a follow-up in the same color
      const followUps = remaining.filter((r) => r.color === c.color || r.value === c.value).length;
      sc = (oppDanger ? 95 : 58) + followUps * 12;
    } else if (c.color === "wild") {
      sc = 14;
    } else {
      sc = 32 + (Number(c.value) || 0);
      // Prefer switching to AI's strongest color when matching by number
      if (c.color === myDomColor && c.color !== state.activeColor) sc += 22;
    }
    return sc;
  };
  playable.sort((a, b) => scoreCard(b) - scoreCard(a));
  const best = playable[0];
  const afterHand = state.guestHand.filter((c) => c.id !== best.id);
  return {
    type: "play",
    cardId: best.id,
    chosenColor: best.color === "wild" ? dominantColor(afterHand) : undefined,
  };
}

function project(state: LastCardState, side: "host" | "guest"): LastCardView {
  const isHost = side === "host";
  return {
    matchId: state.matchId,
    topCard: state.discard[state.discard.length - 1],
    recentDiscard: state.discard.slice(-4),
    activeColor: state.activeColor,
    deckCount: state.deck.length,
    myHand: isHost ? state.hostHand : state.guestHand,
    enemyCount: isHost ? state.guestHand.length : state.hostHand.length,
    isMyTurn: !state.winner && state.turn === side,
    turn: state.turn,
    pendingDraw: state.pendingDraw,
    lastEvent: state.lastEvent,
    winner: state.winner,
  };
}

export const lastCardEngine: TurnGameEngine<LastCardState, LastCardAction, LastCardView> = {
  createInitial: (ctx: TurnContext) => {
    const deck = buildDeck();
    const hostHand = deck.splice(0, 7);
    const guestHand = deck.splice(0, 7);
    // Find first non-wild card to start discard pile
    let startIdx = deck.findIndex((c) => c.color !== "wild" && !["+2", "skip", "reverse"].includes(c.value));
    if (startIdx < 0) startIdx = 0;
    const [first] = deck.splice(startIdx, 1);
    const activeColor: CardColor = first.color === "wild" ? "blue" : first.color;
    return {
      matchId: `lc-${ctx.matchSeq}-${Date.now()}`,
      deck,
      discard: [first],
      activeColor,
      hostHand,
      guestHand,
      turn: "host",
      pendingDraw: 0,
      lastEvent: "Oyun başladı! Aynı renk veya sayıdan bir kart oyna.",
      winner: null,
    };
  },

  reduce: (state, action, actor: GameActor, ctx) => {
    if (state.winner) return state;
    const side: "host" | "guest" = actor === "host" ? "host" : "guest";
    if (actor === "guest" && !ctx.connected) return state;
    if (actor === "ai" && ctx.connected) return state;
    if (state.turn !== side) return state;

    const other: "host" | "guest" = side === "host" ? "guest" : "host";
    const hand = side === "host" ? state.hostHand : state.guestHand;
    const top = state.discard[state.discard.length - 1];

    if (action.type === "draw") {
      const amount = state.pendingDraw > 0 ? state.pendingDraw : 1;
      const { drawn, deck, discard } = drawFromDeck(state.deck, state.discard, amount);
      const nextHand = [...hand, ...drawn];
      return {
        ...state,
        deck,
        discard,
        hostHand: side === "host" ? nextHand : state.hostHand,
        guestHand: side === "guest" ? nextHand : state.guestHand,
        turn: other,
        pendingDraw: 0,
        lastEvent: amount > 1 ? `${amount} kart çekildi! Sıra geçti.` : "Desteden 1 kart çekildi.",
      };
    }

    if (action.type === "play") {
      const card = hand.find((c) => c.id === action.cardId);
      if (!card || !canPlayCard(card, top, state.activeColor, state.pendingDraw)) return state;

      const nextHand = hand.filter((c) => c.id !== card.id);
      const discard = [...state.discard, card];
      const activeColor: CardColor =
        card.color === "wild" ? (action.chosenColor ?? dominantColor(nextHand)) : card.color;

      if (nextHand.length === 0) {
        return {
          ...state,
          discard,
          activeColor,
          hostHand: side === "host" ? nextHand : state.hostHand,
          guestHand: side === "guest" ? nextHand : state.guestHand,
          pendingDraw: 0,
          winner: side,
          lastEvent: "Son kart oynandı!",
        };
      }

      // In 2-player UNO, both Skip and Reverse grant an immediate extra turn!
      const extraTurn = card.value === "skip" || card.value === "reverse";
      const addDraw = card.value === "+2" ? 2 : card.value === "+4" ? 4 : 0;
      const pendingDraw = addDraw > 0 ? state.pendingDraw + addDraw : 0;

      const event =
        nextHand.length === 1
          ? "SON KART!"
          : card.value === "+4"
            ? `+4 oynandı! Yeni renk: ${CARD_COLOR_LABEL[activeColor]}`
            : card.value === "+2"
              ? `+${pendingDraw} kart cezası!`
              : extraTurn
                ? "Rakip atlandı — tekrar hamle!"
                : card.color === "wild"
                  ? `Renk değişti: ${CARD_COLOR_LABEL[activeColor]}`
                  : `${CARD_COLOR_LABEL[activeColor]} ${card.value} oynandı.`;

      return {
        ...state,
        discard,
        activeColor,
        hostHand: side === "host" ? nextHand : state.hostHand,
        guestHand: side === "guest" ? nextHand : state.guestHand,
        turn: extraTurn ? side : other,
        pendingDraw,
        lastEvent: event,
      };
    }

    return state;
  },

  getAiAction: (state, ctx) => {
    if (ctx.connected || state.winner || state.turn !== "guest") return null;
    return chooseAiAction(state, ctx.difficulty);
  },

  aiDelayMs: () => 700,

  projectForHost: (state) => project(state, "host"),
  projectForGuest: (state) => project(state, "guest"),

  getResult: (view, names): MatchResult | null => {
    if (!view.winner) return null;
    const hostWon = view.winner === "host";
    const winnerName = hostWon ? names.hostName : names.guestName;
    return {
      matchId: view.matchId,
      outcome: hostWon ? "host" : names.connected ? "guest" : "ai",
      title: `${winnerName} elini bitirdi!`,
      subtitle: "Tüm kartları ilk bitiren kazandı.",
    };
  },
};
