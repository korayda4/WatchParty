import type { GameActor, GameDifficulty, MatchResult, TurnContext, TurnGameEngine } from "../../contracts";

export type Color = "w" | "b";
export type PieceType = "p" | "n" | "b" | "r" | "q" | "k";
export type Piece = { color: Color; type: PieceType };
export type Square = Piece | null;

export type CastlingRights = { wK: boolean; wQ: boolean; bK: boolean; bQ: boolean };

export type ChessMove = {
  from: number;
  to: number;
  promotion?: PieceType;
};

export type ChessState = {
  matchId: string;
  /** Randomly assigned each match so host isn't always White. */
  hostColor: Color;
  board: Square[]; // 64 squares: 0 = a8 (top-left), 63 = h1 (bottom-right)
  turn: Color;
  castling: CastlingRights;
  enPassant: number | null;
  lastMove: { from: number; to: number } | null;
  lastWasCapture: boolean;
  capturedByWhite: PieceType[];
  capturedByBlack: PieceType[];
  inCheck: boolean;
  status: "play" | "checkmate" | "stalemate" | "draw";
  winner: Color | "draw" | null;
  moveCount: number;
  halfMoveClock: number;
};

export type ChessAction = { type: "move"; from: number; to: number; promotion?: PieceType };

const PIECE_VALUE: Record<PieceType, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };

// Lightweight Piece-Square Tables (from White's perspective; mirrored vertically for Black)
const PST_PAWN = [
  0, 0, 0, 0, 0, 0, 0, 0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
  5, 5, 10, 25, 25, 10, 5, 5,
  0, 0, 0, 20, 20, 0, 0, 0,
  5, -5, -10, 0, 0, -10, -5, 5,
  5, 10, 10, -20, -20, 10, 10, 5,
  0, 0, 0, 0, 0, 0, 0, 0,
];
const PST_KNIGHT = [
  -50, -40, -30, -30, -30, -30, -40, -50,
  -40, -20, 0, 0, 0, 0, -20, -40,
  -30, 0, 10, 15, 15, 10, 0, -30,
  -30, 5, 15, 20, 20, 15, 5, -30,
  -30, 0, 15, 20, 20, 15, 0, -30,
  -30, 5, 10, 15, 15, 10, 5, -30,
  -40, -20, 0, 5, 5, 0, -20, -40,
  -50, -40, -30, -30, -30, -30, -40, -50,
];
const PST_CENTER = [
  -20, -10, -10, -5, -5, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 10, 10, 5, 0, -10,
  -5, 0, 10, 15, 15, 10, 0, -5,
  -5, 0, 10, 15, 15, 10, 0, -5,
  -10, 0, 5, 10, 10, 5, 0, -10,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -20, -10, -10, -5, -5, -10, -10, -20,
];

const rOf = (sq: number) => Math.floor(sq / 8);
const cOf = (sq: number) => sq % 8;
const sqOf = (r: number, c: number) => r * 8 + c;
const opp = (c: Color): Color => (c === "w" ? "b" : "w");

function createInitialBoard(): Square[] {
  const b: Square[] = Array<Square>(64).fill(null);
  const back: PieceType[] = ["r", "n", "b", "q", "k", "b", "n", "r"];
  for (let c = 0; c < 8; c++) {
    b[sqOf(0, c)] = { color: "b", type: back[c] };
    b[sqOf(1, c)] = { color: "b", type: "p" };
    b[sqOf(6, c)] = { color: "w", type: "p" };
    b[sqOf(7, c)] = { color: "w", type: back[c] };
  }
  return b;
}

export function isSquareAttacked(board: Square[], sq: number, byColor: Color): boolean {
  const r = rOf(sq);
  const c = cOf(sq);

  // Pawn attacks
  const pawnRow = byColor === "w" ? r + 1 : r - 1;
  if (pawnRow >= 0 && pawnRow < 8) {
    for (const dc of [-1, 1]) {
      const nc = c + dc;
      if (nc >= 0 && nc < 8) {
        const p = board[sqOf(pawnRow, nc)];
        if (p && p.color === byColor && p.type === "p") return true;
      }
    }
  }

  // Knight attacks
  const knightD: [number, number][] = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, dc] of knightD) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[sqOf(nr, nc)];
      if (p && p.color === byColor && p.type === "n") return true;
    }
  }

  // King attacks
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = board[sqOf(nr, nc)];
        if (p && p.color === byColor && p.type === "k") return true;
      }
    }
  }

  // Orthogonal (Rook / Queen)
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    let nr = r + dr;
    let nc = c + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[sqOf(nr, nc)];
      if (p) {
        if (p.color === byColor && (p.type === "r" || p.type === "q")) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  // Diagonal (Bishop / Queen)
  for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    let nr = r + dr;
    let nc = c + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[sqOf(nr, nc)];
      if (p) {
        if (p.color === byColor && (p.type === "b" || p.type === "q")) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  return false;
}

function findKing(board: Square[], color: Color): number {
  return board.findIndex((p) => p?.color === color && p.type === "k");
}

function applyRawMove(
  board: Square[],
  castling: CastlingRights,
  enPassant: number | null,
  move: ChessMove,
): { board: Square[]; castling: CastlingRights; enPassant: number | null; captured: PieceType | null } {
  const next = board.slice();
  const piece = next[move.from]!;
  let captured: PieceType | null = next[move.to]?.type ?? null;
  let nextEp: number | null = null;
  const nextCastle = { ...castling };

  // En passant capture
  if (piece.type === "p" && move.to === enPassant && !next[move.to]) {
    const capSq = sqOf(rOf(move.from), cOf(move.to));
    captured = next[capSq]?.type ?? "p";
    next[capSq] = null;
  }

  // Castling rook shift
  if (piece.type === "k" && Math.abs(cOf(move.to) - cOf(move.from)) === 2) {
    const row = rOf(move.from);
    if (cOf(move.to) === 6) {
      next[sqOf(row, 5)] = next[sqOf(row, 7)];
      next[sqOf(row, 7)] = null;
    } else if (cOf(move.to) === 2) {
      next[sqOf(row, 3)] = next[sqOf(row, 0)];
      next[sqOf(row, 0)] = null;
    }
  }

  // Pawn double push sets enPassant
  if (piece.type === "p" && Math.abs(rOf(move.to) - rOf(move.from)) === 2) {
    nextEp = sqOf((rOf(move.from) + rOf(move.to)) / 2, cOf(move.from));
  }

  // Promotion
  const promoRank = piece.color === "w" ? 0 : 7;
  const finalType: PieceType = piece.type === "p" && rOf(move.to) === promoRank ? (move.promotion ?? "q") : piece.type;
  next[move.to] = { color: piece.color, type: finalType };
  next[move.from] = null;

  // Update castling rights
  if (piece.type === "k") {
    if (piece.color === "w") {
      nextCastle.wK = false;
      nextCastle.wQ = false;
    } else {
      nextCastle.bK = false;
      nextCastle.bQ = false;
    }
  }
  if (move.from === 63 || move.to === 63) nextCastle.wK = false;
  if (move.from === 56 || move.to === 56) nextCastle.wQ = false;
  if (move.from === 7 || move.to === 7) nextCastle.bK = false;
  if (move.from === 0 || move.to === 0) nextCastle.bQ = false;

  return { board: next, castling: nextCastle, enPassant: nextEp, captured };
}

function generatePseudoMoves(
  board: Square[],
  color: Color,
  castling: CastlingRights,
  enPassant: number | null,
): ChessMove[] {
  const moves: ChessMove[] = [];
  const enemy = opp(color);

  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq];
    if (!p || p.color !== color) continue;
    const r = rOf(sq);
    const c = cOf(sq);

    if (p.type === "p") {
      const dir = color === "w" ? -1 : 1;
      const startRow = color === "w" ? 6 : 1;
      const r1 = r + dir;
      if (r1 >= 0 && r1 < 8 && !board[sqOf(r1, c)]) {
        moves.push({ from: sq, to: sqOf(r1, c) });
        const r2 = r + dir * 2;
        if (r === startRow && !board[sqOf(r2, c)]) {
          moves.push({ from: sq, to: sqOf(r2, c) });
        }
      }
      for (const dc of [-1, 1]) {
        const nc = c + dc;
        if (r1 >= 0 && r1 < 8 && nc >= 0 && nc < 8) {
          const target = sqOf(r1, nc);
          if ((board[target] && board[target]!.color === enemy) || target === enPassant) {
            moves.push({ from: sq, to: target });
          }
        }
      }
    } else if (p.type === "n") {
      for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const t = board[sqOf(nr, nc)];
          if (!t || t.color === enemy) moves.push({ from: sq, to: sqOf(nr, nc) });
        }
      }
    } else if (p.type === "k") {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
            const t = board[sqOf(nr, nc)];
            if (!t || t.color === enemy) moves.push({ from: sq, to: sqOf(nr, nc) });
          }
        }
      }
      // Castling
      const row = color === "w" ? 7 : 0;
      if (r === row && c === 4 && !isSquareAttacked(board, sq, enemy)) {
        const canK = color === "w" ? castling.wK : castling.bK;
        const canQ = color === "w" ? castling.wQ : castling.bQ;
        if (
          canK &&
          !board[sqOf(row, 5)] &&
          !board[sqOf(row, 6)] &&
          board[sqOf(row, 7)]?.type === "r" &&
          !isSquareAttacked(board, sqOf(row, 5), enemy) &&
          !isSquareAttacked(board, sqOf(row, 6), enemy)
        ) {
          moves.push({ from: sq, to: sqOf(row, 6) });
        }
        if (
          canQ &&
          !board[sqOf(row, 3)] &&
          !board[sqOf(row, 2)] &&
          !board[sqOf(row, 1)] &&
          board[sqOf(row, 0)]?.type === "r" &&
          !isSquareAttacked(board, sqOf(row, 3), enemy) &&
          !isSquareAttacked(board, sqOf(row, 2), enemy)
        ) {
          moves.push({ from: sq, to: sqOf(row, 2) });
        }
      }
    } else {
      const dirs: [number, number][] = [];
      if (p.type === "r" || p.type === "q") dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
      if (p.type === "b" || p.type === "q") dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
      for (const [dr, dc] of dirs) {
        let nr = r + dr;
        let nc = c + dc;
        while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const target = sqOf(nr, nc);
          const t = board[target];
          if (!t) {
            moves.push({ from: sq, to: target });
          } else {
            if (t.color === enemy) moves.push({ from: sq, to: target });
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
    }
  }

  return moves;
}

export function getLegalMoves(
  board: Square[],
  color: Color,
  castling: CastlingRights,
  enPassant: number | null,
): ChessMove[] {
  const pseudo = generatePseudoMoves(board, color, castling, enPassant);
  const legal: ChessMove[] = [];
  for (const m of pseudo) {
    const res = applyRawMove(board, castling, enPassant, m);
    const kSq = findKing(res.board, color);
    if (kSq >= 0 && !isSquareAttacked(res.board, kSq, opp(color))) {
      legal.push(m);
    }
  }
  return legal;
}

const PST_KING_MID = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20,
  20, 30, 10, 0, 0, 10, 30, 20,
];

function evaluateBoard(board: Square[], aiColor: Color): number {
  let score = 0; // positive = aiColor advantage
  let wBishops = 0;
  let bBishops = 0;
  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq];
    if (!p) continue;
    const mirror = p.color === "w" ? sq : (7 - rOf(sq)) * 8 + cOf(sq);
    let bonus = 0;
    if (p.type === "p") {
      bonus = PST_PAWN[mirror];
      const rankAdv = p.color === "b" ? rOf(sq) : 7 - rOf(sq);
      if (rankAdv >= 5) bonus += 22;
    } else if (p.type === "n") {
      bonus = PST_KNIGHT[mirror];
    } else if (p.type === "k") {
      bonus = PST_KING_MID[mirror];
    } else {
      bonus = PST_CENTER[mirror];
      if (p.type === "b") {
        if (p.color === "w") wBishops++;
        else bBishops++;
      }
    }
    const val = PIECE_VALUE[p.type] + bonus;
    score += p.color === aiColor ? val : -val;
  }
  const aiBishops = aiColor === "w" ? wBishops : bBishops;
  const oppBishops = aiColor === "w" ? bBishops : wBishops;
  if (aiBishops >= 2) score += 35;
  if (oppBishops >= 2) score -= 35;
  return score;
}

function mvvLvaScore(board: Square[], m: ChessMove): number {
  const victim = board[m.to];
  const attacker = board[m.from];
  let sc = victim ? PIECE_VALUE[victim.type] * 10 - (attacker ? PIECE_VALUE[attacker.type] : 0) : 0;
  if (attacker?.type === "p" && (rOf(m.to) === 0 || rOf(m.to) === 7)) sc += 8000;
  return sc;
}

/** Quiescence search evaluates tactical capture chains so AI never blunders on the horizon. */
function quiesce(
  board: Square[],
  color: Color,
  aiColor: Color,
  castling: CastlingRights,
  enPassant: number | null,
  alpha: number,
  beta: number,
  qDepth: number,
): number {
  const standPat = evaluateBoard(board, aiColor);
  const maxing = color === aiColor;
  if (qDepth <= 0) return standPat;

  if (maxing) {
    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;
  } else {
    if (standPat <= alpha) return alpha;
    if (standPat < beta) beta = standPat;
  }

  const captures = getLegalMoves(board, color, castling, enPassant).filter((m) => board[m.to] !== null);
  captures.sort((a, b) => mvvLvaScore(board, b) - mvvLvaScore(board, a));

  for (const m of captures) {
    const next = applyRawMove(board, castling, enPassant, m);
    const val = quiesce(next.board, opp(color), aiColor, next.castling, next.enPassant, alpha, beta, qDepth - 1);
    if (maxing) {
      if (val >= beta) return beta;
      if (val > alpha) alpha = val;
    } else {
      if (val <= alpha) return alpha;
      if (val < beta) beta = val;
    }
  }
  return maxing ? alpha : beta;
}

function minimax(
  board: Square[],
  color: Color,
  aiColor: Color,
  castling: CastlingRights,
  enPassant: number | null,
  depth: number,
  alpha: number,
  beta: number,
  useQuiescence: boolean,
): [ChessMove | null, number] {
  const moves = getLegalMoves(board, color, castling, enPassant);
  if (moves.length === 0) {
    const kSq = findKing(board, color);
    const inCheck = kSq >= 0 && isSquareAttacked(board, kSq, opp(color));
    if (inCheck) return [null, color === aiColor ? -50000 - depth : 50000 + depth];
    return [null, 0];
  }
  if (depth === 0) {
    const score = useQuiescence
      ? quiesce(board, color, aiColor, castling, enPassant, alpha, beta, 4)
      : evaluateBoard(board, aiColor);
    return [null, score];
  }

  moves.sort((a, b) => mvvLvaScore(board, b) - mvvLvaScore(board, a));

  const maxing = color === aiColor;
  let bestMove = moves[0];
  let bestVal = maxing ? -Infinity : Infinity;

  for (const m of moves) {
    const next = applyRawMove(board, castling, enPassant, m);
    const [, val] = minimax(
      next.board,
      opp(color),
      aiColor,
      next.castling,
      next.enPassant,
      depth - 1,
      alpha,
      beta,
      useQuiescence,
    );
    if (maxing) {
      if (val > bestVal) {
        bestVal = val;
        bestMove = m;
      }
      alpha = Math.max(alpha, bestVal);
    } else {
      if (val < bestVal) {
        bestVal = val;
        bestMove = m;
      }
      beta = Math.min(beta, bestVal);
    }
    if (alpha >= beta) break;
  }
  return [bestMove, bestVal];
}

export function chooseChessAiMove(state: ChessState, difficulty: GameDifficulty): ChessMove | null {
  const aiColor = opp(state.hostColor);
  const moves = getLegalMoves(state.board, state.turn, state.castling, state.enPassant);
  if (moves.length === 0) return null;

  // Opening book for both White (move 0) and Black (move 1)
  if (state.moveCount === 0 && aiColor === "w" && difficulty !== "easy") {
    const openers: ChessMove[] = [
      { from: 52, to: 36 }, // e4
      { from: 51, to: 35 }, // d4
      { from: 62, to: 45 }, // Nf3
    ];
    return openers[Math.floor(Math.random() * openers.length)];
  }
  if (state.moveCount === 1 && aiColor === "b" && difficulty !== "easy" && state.lastMove) {
    const bookReplies: ChessMove[] =
      state.lastMove.to === 36
        ? [{ from: 10, to: 26 }, { from: 12, to: 28 }, { from: 12, to: 20 }]
        : [{ from: 11, to: 27 }, { from: 6, to: 21 }];
    const legalBook = bookReplies.filter((bm) => moves.some((m) => m.from === bm.from && m.to === bm.to));
    if (legalBook.length > 0) return legalBook[Math.floor(Math.random() * legalBook.length)];
  }

  if (difficulty === "easy" && Math.random() < 0.25) {
    return moves[Math.floor(Math.random() * moves.length)];
  }
  const depth = difficulty === "hard" ? 3 : difficulty === "medium" ? 2 : 1;
  const [best] = minimax(
    state.board,
    state.turn,
    aiColor,
    state.castling,
    state.enPassant,
    depth,
    -Infinity,
    Infinity,
    difficulty !== "easy",
  );
  return best ?? moves[0];
}

export const chessEngine: TurnGameEngine<ChessState, ChessAction> = {
  createInitial: (ctx: TurnContext) => ({
    matchId: `ch-${ctx.matchSeq}-${Date.now()}`,
    hostColor: Math.random() < 0.5 ? "w" : "b",
    board: createInitialBoard(),
    turn: "w",
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassant: null,
    lastMove: null,
    lastWasCapture: false,
    capturedByWhite: [],
    capturedByBlack: [],
    inCheck: false,
    status: "play",
    winner: null,
    moveCount: 0,
    halfMoveClock: 0,
  }),

  reduce: (state, action, actor: GameActor, ctx) => {
    if (state.status !== "play" || action.type !== "move") return state;
    const expected: Color = actor === "host" ? state.hostColor : opp(state.hostColor);
    if (actor === "guest" && !ctx.connected) return state;
    if (actor === "ai" && ctx.connected) return state;
    if (state.turn !== expected) return state;

    const legal = getLegalMoves(state.board, state.turn, state.castling, state.enPassant);
    const match = legal.find((m) => m.from === action.from && m.to === action.to);
    if (!match) return state;

    const movingPiece = state.board[action.from]!;
    const applied = applyRawMove(state.board, state.castling, state.enPassant, {
      from: action.from,
      to: action.to,
      promotion: action.promotion ?? "q",
    });

    const nextTurn = opp(state.turn);
    const kSq = findKing(applied.board, nextTurn);
    const inCheck = kSq >= 0 && isSquareAttacked(applied.board, kSq, state.turn);
    const nextLegal = getLegalMoves(applied.board, nextTurn, applied.castling, applied.enPassant);
    const halfMoveClock = movingPiece.type === "p" || applied.captured ? 0 : state.halfMoveClock + 1;

    let status: ChessState["status"] = "play";
    let winner: ChessState["winner"] = null;
    if (nextLegal.length === 0) {
      if (inCheck) {
        status = "checkmate";
        winner = state.turn;
      } else {
        status = "stalemate";
        winner = "draw";
      }
    } else if (halfMoveClock >= 100) {
      status = "draw";
      winner = "draw";
    }

    const capturedByWhite = applied.captured && state.turn === "w"
      ? [...state.capturedByWhite, applied.captured]
      : state.capturedByWhite;
    const capturedByBlack = applied.captured && state.turn === "b"
      ? [...state.capturedByBlack, applied.captured]
      : state.capturedByBlack;

    return {
      ...state,
      board: applied.board,
      turn: nextTurn,
      castling: applied.castling,
      enPassant: applied.enPassant,
      lastMove: { from: action.from, to: action.to },
      lastWasCapture: !!applied.captured,
      capturedByWhite,
      capturedByBlack,
      inCheck,
      status,
      winner,
      moveCount: state.moveCount + 1,
      halfMoveClock,
    };
  },

  getAiAction: (state, ctx) => {
    const aiColor = opp(state.hostColor);
    if (ctx.connected || state.status !== "play" || state.turn !== aiColor) return null;
    const m = chooseChessAiMove(state, ctx.difficulty);
    return m ? { type: "move", from: m.from, to: m.to, promotion: "q" } : null;
  },

  aiDelayMs: () => 520,

  getResult: (state, names): MatchResult | null => {
    if (state.status === "play" || !state.winner) return null;
    if (state.winner === "draw") {
      return {
        matchId: state.matchId,
        outcome: "draw",
        title: state.status === "stalemate" ? "Pat — Berabere" : "Berabere",
        subtitle: `${state.moveCount} hamlede eşitlik.`,
      };
    }
    const hostWon = state.winner === state.hostColor;
    const winnerName = hostWon ? names.hostName : names.guestName;
    return {
      matchId: state.matchId,
      outcome: hostWon ? "host" : names.connected ? "guest" : "ai",
      title: `Şah Mat · ${winnerName} kazandı`,
      subtitle: `${state.moveCount} hamlede mat etti.`,
    };
  },
};
