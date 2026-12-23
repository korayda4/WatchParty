import type { GameDifficulty, MatchResult } from "../../contracts";
import { playGameSound } from "../../sound";
import type { PointerInput, RealtimeSimConfig } from "../../use-realtime-canvas";

export const BM_COLS = 13;
export const BM_ROWS = 9;
export const BM_STAGES = 3;

export type Tile = 0 | 1 | 2; // 0 floor, 1 solid pillar, 2 destructible crate
export type PowerType = "bomb" | "flame" | "speed";

export type BomberActor = {
  id: string;
  team: "blue" | "red";
  x: number;
  y: number;
  facingX: number;
  facingY: number;
  alive: boolean;
  maxBombs: number;
  flame: number;
  speed: number;
  aiTimer: number;
  aiDir: [number, number];
  bombCd: number;
};

export type BombItem = {
  x: number;
  y: number;
  ownerId: string;
  team: "blue" | "red";
  flame: number;
  fuse: number;
  /**
   * Actors currently overlapping this bomb when it was planted can walk freely off it;
   * once their full hitbox leaves the cell, they are removed and the bomb becomes solid!
   */
  passThrough: Set<string>;
};

export type FlameCell = { x: number; y: number; life: number; maxLife: number };
export type PowerPickup = { x: number; y: number; kind: PowerType };

export type BomberSim = {
  matchId: string;
  stage: number;
  grid: Tile[];
  actors: BomberActor[];
  bombs: BombItem[];
  flames: FlameCell[];
  pickups: PowerPickup[];
  stageBanner: number;
  winner: "team" | "ai" | null;
};

export type BomberSnap = {
  matchId: string;
  st: number;
  g: Tile[];
  a: { id: string; team: "blue" | "red"; x: number; y: number; fx: number; fy: number; al: boolean }[];
  b: { x: number; y: number; f: number }[];
  fl: { x: number; y: number; l: number }[];
  pk: { x: number; y: number; k: PowerType }[];
  sb: number;
  w: "team" | "ai" | null;
};

export type BomberHud = {
  stage: number;
  botsLeft: number;
  hostFlame: number;
  hostBombs: number;
};

const gIdx = (c: number, r: number) => r * BM_COLS + c;
const inBounds = (c: number, r: number) => c >= 0 && c < BM_COLS && r >= 0 && r < BM_ROWS;
const ACTOR_RAD = 0.31;

function actorOverlapsCell(x: number, y: number, c: number, r: number): boolean {
  return (
    x + ACTOR_RAD > c &&
    x - ACTOR_RAD < c + 1 &&
    y + ACTOR_RAD > r &&
    y - ACTOR_RAD < r + 1
  );
}

function buildArena(sim: BomberSim, stage: number, difficulty: GameDifficulty) {
  sim.stage = stage;
  sim.bombs = [];
  sim.flames = [];
  sim.pickups = [];
  sim.stageBanner = 1.0;

  const grid: Tile[] = Array<Tile>(BM_COLS * BM_ROWS).fill(0);
  const safe = new Set<string>([
    "1,1", "2,1", "1,2",
    `1,${BM_ROWS - 2}`, `2,${BM_ROWS - 2}`, `1,${BM_ROWS - 3}`,
    `${BM_COLS - 2},1`, `${BM_COLS - 3},1`, `${BM_COLS - 2},2`,
    `${BM_COLS - 2},${BM_ROWS - 2}`, `${BM_COLS - 3},${BM_ROWS - 2}`, `${BM_COLS - 2},${BM_ROWS - 3}`,
  ]);

  for (let r = 0; r < BM_ROWS; r++) {
    for (let c = 0; c < BM_COLS; c++) {
      if (r === 0 || r === BM_ROWS - 1 || c === 0 || c === BM_COLS - 1) {
        grid[gIdx(c, r)] = 1;
      } else if (r % 2 === 0 && c % 2 === 0) {
        grid[gIdx(c, r)] = 1;
      } else if (!safe.has(`${c},${r}`) && Math.random() < 0.6) {
        grid[gIdx(c, r)] = 2;
      }
    }
  }
  sim.grid = grid;

  const botSpeed = difficulty === "hard" ? 2.7 : difficulty === "medium" ? 2.25 : 1.85;
  const host: BomberActor = {
    id: "host",
    team: "blue",
    x: 1.5,
    y: 1.5,
    facingX: 1,
    facingY: 0,
    alive: true,
    maxBombs: 2,
    flame: 2,
    speed: 3.45,
    aiTimer: 0,
    aiDir: [0, 0],
    bombCd: 0,
  };
  const guest: BomberActor = {
    id: "guest",
    team: "blue",
    x: 1.5,
    y: BM_ROWS - 1.5,
    facingX: 1,
    facingY: 0,
    alive: true,
    maxBombs: 2,
    flame: 2,
    speed: 3.45,
    aiTimer: 0,
    aiDir: [0, 0],
    bombCd: 0,
  };

  const bots: BomberActor[] = [
    {
      id: "bot-1",
      team: "red",
      x: BM_COLS - 1.5,
      y: 1.5,
      facingX: -1,
      facingY: 0,
      alive: true,
      maxBombs: 1 + (stage >= 2 ? 1 : 0),
      flame: 2,
      speed: botSpeed,
      aiTimer: 0.4,
      aiDir: [-1, 0],
      bombCd: 1.4,
    },
    {
      id: "bot-2",
      team: "red",
      x: BM_COLS - 1.5,
      y: BM_ROWS - 1.5,
      facingX: -1,
      facingY: 0,
      alive: true,
      maxBombs: 1 + (stage >= 3 ? 1 : 0),
      flame: 2,
      speed: botSpeed,
      aiTimer: 0.4,
      aiDir: [-1, 0],
      bombCd: 1.8,
    },
  ];
  if (stage >= 2) {
    const mc = Math.floor(BM_COLS / 2);
    const mr = Math.floor(BM_ROWS / 2);
    grid[gIdx(mc, mr)] = 0;
    grid[gIdx(mc - 1, mr)] = 0;
    grid[gIdx(mc + 1, mr)] = 0;
    bots.push({
      id: "bot-3",
      team: "red",
      x: mc + 0.5,
      y: mr + 0.5,
      facingX: 0,
      facingY: 1,
      alive: true,
      maxBombs: 2,
      flame: 2 + (stage === 3 ? 1 : 0),
      speed: botSpeed * 1.05,
      aiTimer: 0.5,
      aiDir: [0, 1],
      bombCd: 1.2,
    });
  }

  sim.actors = [host, guest, ...bots];
}

function isBlockedForActor(sim: BomberSim, c: number, r: number, actorId?: string): boolean {
  if (!inBounds(c, r)) return true;
  if (sim.grid[gIdx(c, r)] !== 0) return true;
  for (const b of sim.bombs) {
    if (b.x === c && b.y === r) {
      if (actorId && b.passThrough.has(actorId)) continue;
      return true;
    }
  }
  return false;
}

function moveActor(sim: BomberSim, a: BomberActor, vx: number, vy: number, dt: number) {
  if (vx !== 0 || vy !== 0) {
    a.facingX = Math.sign(vx);
    a.facingY = Math.sign(vy);
  }

  const canStand = (nx: number, ny: number) => {
    const corners: [number, number][] = [
      [nx - ACTOR_RAD, ny - ACTOR_RAD],
      [nx + ACTOR_RAD, ny - ACTOR_RAD],
      [nx - ACTOR_RAD, ny + ACTOR_RAD],
      [nx + ACTOR_RAD, ny + ACTOR_RAD],
    ];
    return corners.every(([cx, cy]) => !isBlockedForActor(sim, Math.floor(cx), Math.floor(cy), a.id));
  };

  if (vx !== 0) {
    const nx = a.x + vx * dt;
    if (canStand(nx, a.y)) {
      a.x = nx;
    } else {
      // Smooth Bomberman lane-corner slide assist
      const centerY = Math.floor(a.y) + 0.5;
      const diffY = centerY - a.y;
      if (Math.abs(diffY) > 0.03 && Math.abs(diffY) < 0.45) {
        const slideY = a.y + Math.sign(diffY) * Math.min(Math.abs(diffY), a.speed * dt);
        if (canStand(a.x, slideY)) a.y = slideY;
      }
    }
  }
  if (vy !== 0) {
    const ny = a.y + vy * dt;
    if (canStand(a.x, ny)) {
      a.y = ny;
    } else {
      const centerX = Math.floor(a.x) + 0.5;
      const diffX = centerX - a.x;
      if (Math.abs(diffX) > 0.03 && Math.abs(diffX) < 0.45) {
        const slideX = a.x + Math.sign(diffX) * Math.min(Math.abs(diffX), a.speed * dt);
        if (canStand(slideX, a.y)) a.x = slideX;
      }
    }
  }

  // Update bomb pass-through sets once actor's hitbox cleanly leaves a bomb cell
  for (const b of sim.bombs) {
    if (b.passThrough.has(a.id) && !actorOverlapsCell(a.x, a.y, b.x, b.y)) {
      b.passThrough.delete(a.id);
    }
  }
}

export function plantBomb(sim: BomberSim, a: BomberActor) {
  const cx = Math.floor(a.x);
  const cy = Math.floor(a.y);
  const activeCount = sim.bombs.filter((b) => b.ownerId === a.id).length;
  if (activeCount >= a.maxBombs) return;
  if (sim.bombs.some((b) => b.x === cx && b.y === cy)) return;

  // Anyone currently overlapping this tile can walk cleanly off it without ever getting trapped!
  const passThrough = new Set<string>();
  for (const other of sim.actors) {
    if (other.alive && actorOverlapsCell(other.x, other.y, cx, cy)) {
      passThrough.add(other.id);
    }
  }
  sim.bombs.push({ x: cx, y: cy, ownerId: a.id, team: a.team, flame: a.flame, fuse: 2.35, passThrough });
  playGameSound("click");
}

function detonateBomb(sim: BomberSim, bomb: BombItem) {
  playGameSound("explode");
  sim.flames.push({ x: bomb.x, y: bomb.y, life: 0.44, maxLife: 0.44 });

  const dirs: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [dc, dr] of dirs) {
    for (let step = 1; step <= bomb.flame; step++) {
      const nc = bomb.x + dc * step;
      const nr = bomb.y + dr * step;
      if (!inBounds(nc, nr)) break;
      const tile = sim.grid[gIdx(nc, nr)];
      if (tile === 1) break;
      sim.flames.push({ x: nc, y: nr, life: 0.44, maxLife: 0.44 });
      for (const other of sim.bombs) {
        if (other.x === nc && other.y === nr && other.fuse > 0.06) other.fuse = 0.05;
      }
      if (tile === 2) {
        sim.grid[gIdx(nc, nr)] = 0;
        if (Math.random() < 0.36) {
          const kinds: PowerType[] = ["bomb", "flame", "speed"];
          sim.pickups.push({ x: nc, y: nr, kind: kinds[Math.floor(Math.random() * kinds.length)] });
        }
        break;
      }
    }
  }
}

function buildDangerSet(sim: BomberSim, extraBomb?: { x: number; y: number; flame: number }): Set<number> {
  const danger = new Set<number>();
  for (const f of sim.flames) danger.add(gIdx(f.x, f.y));
  const allBombs = extraBomb ? [...sim.bombs, extraBomb] : sim.bombs;
  const dirs: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const b of allBombs) {
    danger.add(gIdx(b.x, b.y));
    for (const [dc, dr] of dirs) {
      for (let step = 1; step <= b.flame; step++) {
        const nc = b.x + dc * step;
        const nr = b.y + dr * step;
        if (!inBounds(nc, nr)) break;
        const tile = sim.grid[gIdx(nc, nr)];
        if (tile === 1) break;
        danger.add(gIdx(nc, nr));
        if (tile === 2) break;
      }
    }
  }
  return danger;
}

function bfsFirstStep(
  sim: BomberSim,
  actorId: string,
  startC: number,
  startR: number,
  goal: (c: number, r: number) => boolean,
  avoid?: Set<number>,
  maxDepth = 8,
): [number, number] | null {
  const dirs: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const visited = new Set<number>([gIdx(startC, startR)]);
  const queue: { c: number; r: number; first: [number, number]; d: number }[] = [];

  for (const dir of dirs) {
    const nc = startC + dir[0];
    const nr = startR + dir[1];
    if (isBlockedForActor(sim, nc, nr, actorId)) continue;
    const key = gIdx(nc, nr);
    if (avoid?.has(key) && !goal(nc, nr)) continue;
    if (goal(nc, nr)) return dir;
    visited.add(key);
    queue.push({ c: nc, r: nr, first: dir, d: 1 });
  }

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.d >= maxDepth) continue;
    for (const [dc, dr] of dirs) {
      const nc = cur.c + dc;
      const nr = cur.r + dr;
      if (isBlockedForActor(sim, nc, nr, actorId)) continue;
      const key = gIdx(nc, nr);
      if (visited.has(key)) continue;
      if (avoid?.has(key) && !goal(nc, nr)) continue;
      if (goal(nc, nr)) return cur.first;
      visited.add(key);
      queue.push({ c: nc, r: nr, first: cur.first, d: cur.d + 1 });
    }
  }
  return null;
}

function stepAiBomber(sim: BomberSim, a: BomberActor, dt: number) {
  a.aiTimer -= dt;
  a.bombCd = Math.max(0, a.bombCd - dt);
  const cx = Math.floor(a.x);
  const cy = Math.floor(a.y);

  const danger = buildDangerSet(sim);
  const dirs: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  if (danger.has(gIdx(cx, cy))) {
    const escape = bfsFirstStep(sim, a.id, cx, cy, (c, r) => !danger.has(gIdx(c, r)), undefined, 7);
    a.aiDir = escape ?? dirs.find(([dc, dr]) => !isBlockedForActor(sim, cx + dc, cy + dr, a.id)) ?? [0, 0];
  } else if (
    a.aiTimer <= 0 ||
    isBlockedForActor(sim, cx + a.aiDir[0], cy + a.aiDir[1], a.id) ||
    danger.has(gIdx(cx + a.aiDir[0], cy + a.aiDir[1]))
  ) {
    a.aiTimer = 0.35;
    const toPickup =
      sim.pickups.length > 0
        ? bfsFirstStep(sim, a.id, cx, cy, (c, r) => sim.pickups.some((p) => p.x === c && p.y === r), danger, 7)
        : null;
    if (toPickup) {
      a.aiDir = toPickup;
    } else {
      const toTarget = bfsFirstStep(
        sim,
        a.id,
        cx,
        cy,
        (c, r) =>
          dirs.some(([dc, dr]) => inBounds(c + dc, r + dr) && sim.grid[gIdx(c + dc, r + dr)] === 2) ||
          sim.actors.some(
            (other) => other.alive && other.team !== a.team && Math.hypot(other.x - (c + 0.5), other.y - (r + 0.5)) < 1.8,
          ),
        danger,
        8,
      );
      if (toTarget) a.aiDir = toTarget;
      else {
        const safeDirs = dirs.filter(
          ([dc, dr]) => !isBlockedForActor(sim, cx + dc, cy + dr, a.id) && !danger.has(gIdx(cx + dc, cy + dr)),
        );
        a.aiDir = safeDirs.length > 0 ? safeDirs[Math.floor(Math.random() * safeDirs.length)] : [0, 0];
      }
    }
  }

  if (!danger.has(gIdx(cx, cy)) && danger.has(gIdx(cx + a.aiDir[0], cy + a.aiDir[1]))) {
    a.aiDir = [0, 0];
  }
  moveActor(sim, a, a.aiDir[0] * a.speed, a.aiDir[1] * a.speed, dt);

  if (a.bombCd <= 0 && !danger.has(gIdx(cx, cy))) {
    const nearTarget =
      dirs.some(([dc, dr]) => inBounds(cx + dc, cy + dr) && sim.grid[gIdx(cx + dc, cy + dr)] === 2) ||
      sim.actors.some((other) => other.alive && other.team !== a.team && Math.hypot(other.x - a.x, other.y - a.y) < 2.1);
    if (nearTarget) {
      const futureDanger = buildDangerSet(sim, { x: cx, y: cy, flame: a.flame });
      const canEscape = bfsFirstStep(sim, a.id, cx, cy, (c, r) => !futureDanger.has(gIdx(c, r)), undefined, 6);
      if (canEscape) {
        plantBomb(sim, a);
        a.aiDir = canEscape;
        a.bombCd = 2.6;
      }
    }
  }
}

export const bomberArenaConfig: RealtimeSimConfig<BomberSim, BomberSnap, BomberHud> = {
  gameId: "bomber-arena",
  aspect: BM_COLS / BM_ROWS,

  createSim: ({ difficulty, matchSeq }) => {
    const sim: BomberSim = {
      matchId: `bm-${matchSeq}-${Date.now()}`,
      stage: 1,
      grid: [],
      actors: [],
      bombs: [],
      flames: [],
      pickups: [],
      stageBanner: 1.0,
      winner: null,
    };
    buildArena(sim, 1, difficulty);
    return sim;
  },

  step: (sim, dt, inputs: { host: PointerInput; guest: PointerInput }, opts) => {
    if (sim.winner) return;
    if (sim.stageBanner > 0) {
      sim.stageBanner = Math.max(0, sim.stageBanner - dt);
      return;
    }

    for (const [idx, inp, isAiAlly] of [
      [0, inputs.host, false],
      [1, inputs.guest, !opts.connected],
    ] as const) {
      const a = sim.actors[idx];
      if (!a || !a.alive) continue;
      if (!isAiAlly) {
        let vx = (inp.mx ?? 0) * a.speed;
        let vy = (inp.my ?? 0) * a.speed;
        if (vx === 0 && vy === 0 && inp.down) {
          const dx = inp.x * BM_COLS - a.x;
          const dy = inp.y * BM_ROWS - a.y;
          if (Math.hypot(dx, dy) > 0.35) {
            if (Math.abs(dx) > Math.abs(dy)) vx = Math.sign(dx) * a.speed;
            else vy = Math.sign(dy) * a.speed;
          }
        }
        moveActor(sim, a, vx, vy, dt);
        if (inp.special) plantBomb(sim, a);
      } else {
        stepAiBomber(sim, a, dt);
      }
    }

    for (let i = 2; i < sim.actors.length; i++) {
      const bot = sim.actors[i];
      if (bot.alive) stepAiBomber(sim, bot, dt);
    }

    // Power-ups
    for (const a of sim.actors) {
      if (!a.alive) continue;
      const cx = Math.floor(a.x);
      const cy = Math.floor(a.y);
      for (let pi = sim.pickups.length - 1; pi >= 0; pi--) {
        const pk = sim.pickups[pi];
        if (pk.x === cx && pk.y === cy) {
          sim.pickups.splice(pi, 1);
          playGameSound("powerup");
          if (pk.kind === "bomb") a.maxBombs = Math.min(5, a.maxBombs + 1);
          else if (pk.kind === "flame") a.flame = Math.min(5, a.flame + 1);
          else a.speed = Math.min(4.8, a.speed + 0.4);
        }
      }
    }

    for (let bi = sim.bombs.length - 1; bi >= 0; bi--) {
      sim.bombs[bi].fuse -= dt;
      if (sim.bombs[bi].fuse <= 0) {
        const [bomb] = sim.bombs.splice(bi, 1);
        detonateBomb(sim, bomb);
      }
    }

    for (let fi = sim.flames.length - 1; fi >= 0; fi--) {
      sim.flames[fi].life -= dt;
      if (sim.flames[fi].life <= 0) sim.flames.splice(fi, 1);
    }

    for (const a of sim.actors) {
      if (!a.alive) continue;
      const cx = Math.floor(a.x);
      const cy = Math.floor(a.y);
      if (sim.flames.some((f) => f.x === cx && f.y === cy)) {
        a.alive = false;
        playGameSound("error");
      }
    }

    const blueAlive = sim.actors.some((a) => a.team === "blue" && a.alive);
    if (!blueAlive) {
      sim.winner = "ai";
      return;
    }
    const redAlive = sim.actors.some((a) => a.team === "red" && a.alive);
    if (!redAlive) {
      if (sim.stage >= BM_STAGES) sim.winner = "team";
      else {
        playGameSound("combo");
        buildArena(sim, sim.stage + 1, opts.difficulty);
      }
    }
  },

  toSnapshot: (sim) => ({
    matchId: sim.matchId,
    st: sim.stage,
    g: sim.grid.slice(),
    a: sim.actors.map((a) => ({ id: a.id, team: a.team, x: a.x, y: a.y, fx: a.facingX, fy: a.facingY, al: a.alive })),
    b: sim.bombs.map((b) => ({ x: b.x, y: b.y, f: b.fuse })),
    fl: sim.flames.map((f) => ({ x: f.x, y: f.y, l: f.life / f.maxLife })),
    pk: sim.pickups.map((p) => ({ x: p.x, y: p.y, k: p.kind })),
    sb: sim.stageBanner,
    w: sim.winner,
  }),

  render: (ctx, snap, { w, h }, role) => {
    const cw = w / BM_COLS;
    const ch = h / BM_ROWS;
    const depth = Math.max(4, ch * 0.14);

    ctx.clearRect(0, 0, w, h);

    // 2.5D Textured Floor & Raised Beveled Walls / Crates
    for (let r = 0; r < BM_ROWS; r++) {
      for (let c = 0; c < BM_COLS; c++) {
        const t = snap.g[gIdx(c, r)];
        const x = c * cw;
        const y = r * ch;

        // Matte stone floor tiles
        ctx.fillStyle = (r + c) % 2 === 0 ? "#181d24" : "#14181f";
        ctx.fillRect(x, y, cw, ch);

        // Cast shadow from solid block above
        if (t === 0 && r > 0 && snap.g[gIdx(c, r - 1)] !== 0) {
          ctx.fillStyle = "rgba(0,0,0,0.28)";
          ctx.fillRect(x, y, cw, depth * 0.85);
        }

        if (t === 1) {
          // 2.5D Extruded Stone Pillar (front face + top cap + bevel highlight)
          ctx.fillStyle = "#1c212b";
          ctx.fillRect(x + 1, y + 1, cw - 2, ch - 2);
          ctx.fillStyle = "#2d3543";
          ctx.beginPath();
          ctx.roundRect(x + 2, y + 1, cw - 4, ch - depth - 1, 4);
          ctx.fill();
          ctx.strokeStyle = "rgba(255,255,255,0.1)";
          ctx.lineWidth = 1;
          ctx.stroke();
        } else if (t === 2) {
          // 2.5D Banded Wooden Crate
          ctx.fillStyle = "#3a2718";
          ctx.beginPath();
          ctx.roundRect(x + 3, y + 3, cw - 6, ch - 4, 4);
          ctx.fill();
          ctx.fillStyle = "#63442a";
          ctx.beginPath();
          ctx.roundRect(x + 3, y + 2, cw - 6, ch - depth - 2, 4);
          ctx.fill();
          // Plank slats & corner rivets
          ctx.strokeStyle = "#3d2817";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(x + 5, y + (ch - depth) * 0.5);
          ctx.lineTo(x + cw - 5, y + (ch - depth) * 0.5);
          ctx.stroke();
          ctx.strokeStyle = "rgba(255,214,153,0.16)";
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 4, y + 3, cw - 8, ch - depth - 4);
        }
      }
    }

    // Power-ups
    for (const pk of snap.pk) {
      const cx = (pk.x + 0.5) * cw;
      const cy = (pk.y + 0.5) * ch;
      const col = pk.k === "bomb" ? "#0a84ff" : pk.k === "flame" ? "#ff9f0a" : "#30d158";
      ctx.fillStyle = `${col}26`;
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(cx - cw * 0.28, cy - ch * 0.28, cw * 0.56, ch * 0.56, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.font = `700 ${Math.max(10, Math.round(ch * 0.26))}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(pk.k === "bomb" ? "+B" : pk.k === "flame" ? "+A" : "+H", cx, cy + 0.5);
    }

    // 3D Glossy Bombs with sparkling fuse
    for (const b of snap.b) {
      const cx = (b.x + 0.5) * cw;
      const cy = (b.y + 0.52) * ch;
      const pulse = 1 + Math.sin(b.f * 16) * 0.08;
      const r = Math.min(cw, ch) * 0.32 * pulse;
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.beginPath();
      ctx.ellipse(cx, cy + r * 0.8, r * 0.9, r * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();

      const grad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
      grad.addColorStop(0, b.f < 0.65 ? "#ff7b72" : "#4b5563");
      grad.addColorStop(0.5, b.f < 0.65 ? "#ff453a" : "#181c23");
      grad.addColorStop(1, "#090b0f");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      // Fuse spark
      ctx.strokeStyle = "#d6a56e";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + r * 0.3, cy - r * 0.7);
      ctx.quadraticCurveTo(cx + r * 0.7, cy - r * 1.15, cx + r * 0.9, cy - r * 0.9);
      ctx.stroke();
      ctx.fillStyle = "#ffd60a";
      ctx.beginPath();
      ctx.arc(cx + r * 0.9, cy - r * 0.9, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Multi-layered Soft Fading Cross Explosions
    for (const f of snap.fl) {
      const alpha = Math.max(0, Math.min(1, f.l));
      ctx.fillStyle = `rgba(255, 110, 20, ${0.75 * alpha})`;
      ctx.beginPath();
      ctx.roundRect(f.x * cw + 2, f.y * ch + 2, cw - 4, ch - 4, 6);
      ctx.fill();
      ctx.fillStyle = `rgba(255, 224, 90, ${0.9 * alpha})`;
      ctx.beginPath();
      ctx.roundRect(f.x * cw + cw * 0.2, f.y * ch + ch * 0.2, cw * 0.6, ch * 0.6, 4);
      ctx.fill();
    }

    // Stylized 2.5D Bomber Characters with Helmet, Visor & Drop Shadow
    for (const a of snap.a) {
      if (!a.al) continue;
      const cx = a.x * cw;
      const cy = a.y * ch;
      const r = Math.min(cw, ch) * 0.35;
      const isMe = (role === "host" && a.id === "host") || (role === "guest" && a.id === "guest");
      const col = a.team === "blue" ? (a.id === "host" ? "#0a84ff" : "#30d158") : "#ff453a";

      // Ground shadow
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.beginPath();
      ctx.ellipse(cx, cy + r * 0.75, r * 0.88, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();

      // Body / Helmet sphere
      const bodyGrad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.4, r * 0.1, cx, cy, r);
      bodyGrad.addColorStop(0, "#ffffff");
      bodyGrad.addColorStop(0.28, col);
      bodyGrad.addColorStop(1, "#0d1117");
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.arc(cx, cy - r * 0.1, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isMe ? "#ffffff" : "rgba(0,0,0,0.45)";
      ctx.lineWidth = isMe ? 2.2 : 1.4;
      ctx.stroke();

      // Visor + eyes shifted toward movement direction
      const vx = cx + a.fx * r * 0.2;
      const vy = cy - r * 0.12 + a.fy * r * 0.15;
      ctx.fillStyle = "#10141c";
      ctx.beginPath();
      ctx.roundRect(vx - r * 0.52, vy - r * 0.24, r * 1.04, r * 0.46, r * 0.22);
      ctx.fill();
      ctx.fillStyle = "#e6e8eb";
      ctx.beginPath();
      ctx.arc(vx - r * 0.2, vy, 2.3, 0, Math.PI * 2);
      ctx.arc(vx + r * 0.2, vy, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    if (snap.sb > 0.1) {
      ctx.fillStyle = "rgba(0,0,0,0.48)";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#f8fafc";
      ctx.font = `700 ${Math.round(h * 0.075)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`ARENA ${snap.st}/${BM_STAGES}`, w / 2, h / 2);
    }
  },

  getHud: (snap) => ({
    stage: snap.st,
    botsLeft: snap.a.filter((a) => a.team === "red" && a.al).length,
    hostFlame: 2,
    hostBombs: 2,
  }),

  getResult: (snap): MatchResult | null => {
    if (!snap.w) return null;
    const won = snap.w === "team";
    return {
      matchId: snap.matchId,
      outcome: won ? "team" : "ai",
      title: won ? "Tüm AI Botları Temizlendi!" : "Takım Elendi!",
      subtitle: won ? `${BM_STAGES} arena tamamlandı!` : `Arena ${snap.st}/${BM_STAGES}`,
    };
  },
};
