import type { GameActor, GameDifficulty, MatchResult, TurnContext, TurnGameEngine } from "../../contracts";

export const GRID = 10;
export const SHIP_SIZES = [5, 4, 3, 3, 2] as const;

export type Ship = {
  id: number;
  size: number;
  cells: number[];
};

export type ShotCell = 0 | 1 | 2; // 0 unknown, 1 miss, 2 hit

export type BattleshipState = {
  matchId: string;
  phase: "setup" | "battle" | "over";
  hostShips: Ship[];
  guestShips: Ship[];
  hostReady: boolean;
  guestReady: boolean;
  /** Shots fired BY host AT guest's board. */
  hostShots: ShotCell[];
  /** Shots fired BY guest AT host's board. */
  guestShots: ShotCell[];
  turn: "host" | "guest";
  winner: "host" | "guest" | null;
  lastEvent: string | null;
  lastShotIdx: number | null;
};

/**
 * Projected view sent to each peer: opponent's un-sunk ship coordinates are stripped
 * so nobody can inspect hidden ship positions.
 */
export type BattleshipView = {
  matchId: string;
  phase: "setup" | "battle" | "over";
  myShips: Ship[];
  enemySunkShips: Ship[];
  enemyTotalShips: number;
  myReady: boolean;
  enemyReady: boolean;
  myShots: ShotCell[];
  enemyShots: ShotCell[];
  isMyTurn: boolean;
  turn: "host" | "guest";
  winner: "host" | "guest" | null;
  lastEvent: string | null;
  lastShotIdx: number | null;
};

export type BattleshipAction =
  | { type: "randomize" }
  | { type: "place"; shipId: number; row: number; col: number; horizontal: boolean }
  | { type: "ready" }
  | { type: "fire"; index: number };

const toIdx = (r: number, c: number) => r * GRID + c;

export function canPlaceShip(ships: Ship[], shipId: number, size: number, row: number, col: number, horizontal: boolean): number[] | null {
  const cells: number[] = [];
  const occupied = new Set<number>();
  for (const s of ships) {
    if (s.id === shipId) continue;
    for (const c of s.cells) occupied.add(c);
  }
  for (let i = 0; i < size; i++) {
    const r = horizontal ? row : row + i;
    const c = horizontal ? col + i : col;
    if (r < 0 || r >= GRID || c < 0 || c >= GRID) return null;
    const id = toIdx(r, c);
    if (occupied.has(id)) return null;
    cells.push(id);
  }
  return cells;
}

export function generateRandomFleet(): Ship[] {
  const ships: Ship[] = [];
  for (let id = 0; id < SHIP_SIZES.length; id++) {
    const size = SHIP_SIZES[id];
    let placed: number[] | null = null;
    for (let attempt = 0; attempt < 200; attempt++) {
      const horizontal = Math.random() < 0.5;
      const row = Math.floor(Math.random() * GRID);
      const col = Math.floor(Math.random() * GRID);
      const cells = canPlaceShip(ships, id, size, row, col, horizontal);
      if (cells) {
        placed = cells;
        break;
      }
    }
    if (!placed) {
      // Deterministic fallback scan
      outer: for (let r = 0; r < GRID; r++) {
        for (let c = 0; c < GRID; c++) {
          for (const h of [true, false]) {
            const cells = canPlaceShip(ships, id, size, r, c, h);
            if (cells) {
              placed = cells;
              break outer;
            }
          }
        }
      }
    }
    ships.push({ id, size, cells: placed ?? [] });
  }
  return ships;
}

function isSunk(ship: Ship, shots: ShotCell[]): boolean {
  return ship.cells.length > 0 && ship.cells.every((c) => shots[c] === 2);
}

function allSunk(ships: Ship[], shots: ShotCell[]): boolean {
  return ships.length > 0 && ships.every((s) => isSunk(s, shots));
}

function chooseAiShot(shots: ShotCell[], hostShips: Ship[], difficulty: GameDifficulty): number {
  const unshot: number[] = [];
  for (let i = 0; i < GRID * GRID; i++) {
    if (shots[i] === 0) unshot.push(i);
  }
  if (unshot.length === 0) return -1;

  const unsunkShips = hostShips.filter((s) => !isSunk(s, shots));
  const activeHits: number[] = [];
  for (let i = 0; i < GRID * GRID; i++) {
    if (shots[i] !== 2) continue;
    const owner = hostShips.find((s) => s.cells.includes(i));
    if (owner && !isSunk(owner, shots)) activeHits.push(i);
  }

  // Target mode: finish off damaged ships cleanly (extending collinear hit lines first!)
  if (activeHits.length > 0 && (difficulty !== "easy" || Math.random() < 0.7)) {
    const candidates: number[] = [];
    if (activeHits.length >= 2) {
      const sameRow = activeHits.every((h) => Math.floor(h / GRID) === Math.floor(activeHits[0] / GRID));
      const sameCol = activeHits.every((h) => h % GRID === activeHits[0] % GRID);
      if (sameRow) {
        const sorted = [...activeHits].sort((a, b) => a - b);
        const r = Math.floor(sorted[0] / GRID);
        const left = (sorted[0] % GRID) - 1;
        const right = (sorted[sorted.length - 1] % GRID) + 1;
        if (left >= 0 && shots[toIdx(r, left)] === 0) candidates.push(toIdx(r, left));
        if (right < GRID && shots[toIdx(r, right)] === 0) candidates.push(toIdx(r, right));
      } else if (sameCol) {
        const sorted = [...activeHits].sort((a, b) => a - b);
        const c = sorted[0] % GRID;
        const up = Math.floor(sorted[0] / GRID) - 1;
        const down = Math.floor(sorted[sorted.length - 1] / GRID) + 1;
        if (up >= 0 && shots[toIdx(up, c)] === 0) candidates.push(toIdx(up, c));
        if (down < GRID && shots[toIdx(down, c)] === 0) candidates.push(toIdx(down, c));
      }
    }
    if (candidates.length === 0) {
      for (const h of activeHits) {
        const r = Math.floor(h / GRID);
        const c = h % GRID;
        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < GRID && nc >= 0 && nc < GRID && shots[toIdx(nr, nc)] === 0) {
            candidates.push(toIdx(nr, nc));
          }
        }
      }
    }
    if (candidates.length > 0) return candidates[Math.floor(Math.random() * candidates.length)];
  }

  // Probabilistic Density Map Hunt (Hard & Medium): counts how many valid placements of remaining ships cover each cell!
  if (difficulty !== "easy" && unsunkShips.length > 0) {
    const density = new Float64Array(GRID * GRID);
    for (const ship of unsunkShips) {
      const len = ship.size;
      for (let r = 0; r < GRID; r++) {
        for (let c = 0; c < GRID; c++) {
          // Horizontal placement
          if (c + len <= GRID) {
            let valid = true;
            for (let k = 0; k < len; k++) {
              if (shots[toIdx(r, c + k)] !== 0) {
                valid = false;
                break;
              }
            }
            if (valid) {
              for (let k = 0; k < len; k++) density[toIdx(r, c + k)] += 1;
            }
          }
          // Vertical placement
          if (r + len <= GRID) {
            let valid = true;
            for (let k = 0; k < len; k++) {
              if (shots[toIdx(r + k, c)] !== 0) {
                valid = false;
                break;
              }
            }
            if (valid) {
              for (let k = 0; k < len; k++) density[toIdx(r + k, c)] += 1;
            }
          }
        }
      }
    }

    let bestScore = -1;
    let bestCells: number[] = [];
    for (const i of unshot) {
      const parityBonus = difficulty === "hard" && (Math.floor(i / GRID) + (i % GRID)) % 2 === 0 ? 0.35 : 0;
      const sc = density[i] + parityBonus;
      if (sc > bestScore) {
        bestScore = sc;
        bestCells = [i];
      } else if (Math.abs(sc - bestScore) < 0.01) {
        bestCells.push(i);
      }
    }
    if (bestCells.length > 0) return bestCells[Math.floor(Math.random() * bestCells.length)];
  }

  return unshot[Math.floor(Math.random() * unshot.length)];
}

function project(state: BattleshipState, side: "host" | "guest"): BattleshipView {
  const isHost = side === "host";
  const myShips = isHost ? state.hostShips : state.guestShips;
  const enemyShips = isHost ? state.guestShips : state.hostShips;
  const myShots = isHost ? state.hostShots : state.guestShots;
  const enemyShots = isHost ? state.guestShots : state.hostShots;
  const enemySunkShips =
    state.phase === "over" ? enemyShips : enemyShips.filter((s) => isSunk(s, myShots));

  return {
    matchId: state.matchId,
    phase: state.phase,
    myShips,
    enemySunkShips,
    enemyTotalShips: enemyShips.length,
    myReady: isHost ? state.hostReady : state.guestReady,
    enemyReady: isHost ? state.guestReady : state.hostReady,
    myShots,
    enemyShots,
    isMyTurn: state.phase === "battle" && state.turn === side,
    turn: state.turn,
    winner: state.winner,
    lastEvent: state.lastEvent,
    lastShotIdx: state.lastShotIdx,
  };
}

export const battleshipEngine: TurnGameEngine<BattleshipState, BattleshipAction, BattleshipView> = {
  createInitial: (ctx: TurnContext) => ({
    matchId: `bs-${ctx.matchSeq}-${Date.now()}`,
    phase: "setup",
    hostShips: generateRandomFleet(),
    guestShips: generateRandomFleet(),
    hostReady: false,
    guestReady: !ctx.connected, // AI is ready immediately
    hostShots: Array<ShotCell>(GRID * GRID).fill(0),
    guestShots: Array<ShotCell>(GRID * GRID).fill(0),
    turn: "host",
    winner: null,
    lastEvent: "Filonu yerleştir ve Hazırım'a bas.",
    lastShotIdx: null,
  }),

  reduce: (state, action, actor: GameActor, ctx) => {
    const side: "host" | "guest" = actor === "host" ? "host" : "guest";

    if (state.phase === "setup") {
      if (actor === "ai") return state;
      const isReady = side === "host" ? state.hostReady : state.guestReady;
      if (action.type === "randomize") {
        if (isReady) return state;
        const fleet = generateRandomFleet();
        return side === "host" ? { ...state, hostShips: fleet } : { ...state, guestShips: fleet };
      }
      if (action.type === "place") {
        if (isReady) return state;
        const ships = side === "host" ? state.hostShips : state.guestShips;
        const target = ships.find((s) => s.id === action.shipId);
        if (!target) return state;
        const cells = canPlaceShip(ships, target.id, target.size, action.row, action.col, action.horizontal);
        if (!cells) return state;
        const nextShips = ships.map((s) => (s.id === target.id ? { ...s, cells } : s));
        return side === "host" ? { ...state, hostShips: nextShips } : { ...state, guestShips: nextShips };
      }
      if (action.type === "ready") {
        const hostReady = side === "host" ? true : state.hostReady;
        const guestReady = side === "guest" ? true : !ctx.connected ? true : state.guestReady;
        const bothReady = hostReady && guestReady;
        return {
          ...state,
          hostReady,
          guestReady,
          phase: bothReady ? "battle" : "setup",
          lastEvent: bothReady ? "Savaş başladı! İlk atış sırası hazır." : "Rakip filosunu yerleştiriyor…",
        };
      }
      return state;
    }

    if (state.phase === "battle" && action.type === "fire") {
      if (actor === "guest" && !ctx.connected) return state;
      if (actor === "ai" && ctx.connected) return state;
      if (state.turn !== side) return state;
      if (action.index < 0 || action.index >= GRID * GRID) return state;

      const shots = (side === "host" ? state.hostShots : state.guestShots).slice();
      if (shots[action.index] !== 0) return state;

      const targetShips = side === "host" ? state.guestShips : state.hostShips;
      const hitShip = targetShips.find((s) => s.cells.includes(action.index));
      shots[action.index] = hitShip ? 2 : 1;

      const sunkNow = hitShip ? isSunk(hitShip, shots) : false;
      const won = allSunk(targetShips, shots);

      const nextShotsPatch = side === "host" ? { hostShots: shots } : { guestShots: shots };
      return {
        ...state,
        ...nextShotsPatch,
        phase: won ? "over" : "battle",
        winner: won ? side : null,
        // Bonus turn on hit makes Battleship thrilling & snappy!
        turn: won ? state.turn : hitShip ? side : side === "host" ? "guest" : "host",
        lastEvent: won
          ? "Tüm düşman filosu batırıldı!"
          : sunkNow
            ? `${hitShip!.size} karelik gemi batırıldı! Ekstra atış!`
            : hitShip
              ? "İsabet! Bir atış daha kazanıldı."
              : "Karavana — sıra rakibe geçti.",
        lastShotIdx: action.index,
      };
    }

    return state;
  },

  getAiAction: (state, ctx) => {
    if (ctx.connected || state.phase !== "battle" || state.turn !== "guest") return null;
    const index = chooseAiShot(state.guestShots, state.hostShips, ctx.difficulty);
    return index >= 0 ? { type: "fire", index } : null;
  },

  aiDelayMs: () => 620,

  projectForHost: (state) => project(state, "host"),
  projectForGuest: (state) => project(state, "guest"),

  getResult: (view, names): MatchResult | null => {
    if (view.phase !== "over" || !view.winner) return null;
    const hostWon = view.winner === "host";
    const winnerName = hostWon ? names.hostName : names.guestName;
    return {
      matchId: view.matchId,
      outcome: hostWon ? "host" : names.connected ? "guest" : "ai",
      title: `${winnerName} denizlere hakim oldu!`,
      subtitle: "Rakip filodaki tüm gemiler batırıldı.",
    };
  },
};
