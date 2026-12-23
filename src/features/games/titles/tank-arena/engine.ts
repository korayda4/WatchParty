import type { GameDifficulty, MatchResult } from "../../contracts";
import { playGameSound } from "../../sound";
import type { PointerInput, RealtimeSimConfig } from "../../use-realtime-canvas";

const W = 1.6;
const H = 1.0;
const MAZE_COLS = 8;
const MAZE_ROWS = 5;
const CELL = 0.2; // 8 * 0.2 = 1.6, 5 * 0.2 = 1.0
const WALL_THICK = 0.022;
const TANK_R = 0.032;
const BULLET_R = 0.01;
export const TANK_STAGES = 5;
export const MAX_AMMO = 5;
const FULL_RELOAD_SEC = 2.1;
const SHOT_COOLDOWN = 0.24;

export type TankPowerKind =
  | "rapid"
  | "explosive"
  | "speed"
  | "homing"
  | "shield"
  | "triple"
  | "ricochet";

export const POWER_META: Record<TankPowerKind, { label: string; short: string; color: string; duration: number }> = {
  rapid: { label: "Hızlı Atış", short: "⚡", color: "#ffd60a", duration: 8 },
  explosive: { label: "Patlama Mermisi", short: "✸", color: "#ff453a", duration: 9 },
  speed: { label: "Turbo Hız", short: "»", color: "#30d158", duration: 8 },
  homing: { label: "Takip Füzesi", short: "◎", color: "#bf5af2", duration: 9 },
  shield: { label: "Enerji Kalkanı", short: "◈", color: "#64d2ff", duration: 11 },
  triple: { label: "Üçlü Atış", short: "⋮", color: "#ff9f0a", duration: 8 },
  ricochet: { label: "Süper Sekme +Can", short: "↺", color: "#5ac8fa", duration: 10 },
};

const ALL_POWERS: TankPowerKind[] = ["rapid", "explosive", "speed", "homing", "shield", "triple", "ricochet"];

export type WallBlock = { x: number; y: number; w: number; h: number; destructible: boolean; hp: number };

export type GroundPower = {
  id: number;
  x: number;
  y: number;
  kind: TankPowerKind;
  life: number;
};

export type SoftBurst = {
  x: number;
  y: number;
  r: number;
  maxR: number;
  color: string;
  life: number;
  maxLife: number;
};

export type TankEntity = {
  id: string;
  team: "blue" | "red";
  kind: "host" | "guest" | "scout" | "heavy" | "boss";
  x: number;
  y: number;
  hullAngle: number;
  treadOffset: number;
  angle: number;
  hp: number;
  hpVis: number;
  maxHp: number;
  ammo: number;
  ammoVis: number;
  reloading: number;
  fireCd: number;
  recoil: number;
  shieldHits: number;
  power: TankPowerKind | null;
  powerTime: number;
  alive: boolean;
  aiDir: number;
  aiTimer: number;
};

export type TankBullet = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  team: "blue" | "red";
  shooterId: string;
  armTimer: number; // brief muzzle exit grace; after this or after a bounce, own shells CAN kill you!
  bouncedOnce: boolean;
  bounces: number;
  explosive: boolean;
  homing: boolean;
  wobblePhase: number;
  life: number;
};

export type TankSim = {
  matchId: string;
  stage: number;
  walls: WallBlock[];
  tanks: TankEntity[];
  bullets: TankBullet[];
  powers: GroundPower[];
  bursts: SoftBurst[];
  powerSpawnIn: number;
  nextPowerId: number;
  kills: number;
  stageBanner: number;
  winner: "team" | "ai" | null;
};

export type TankSnap = {
  matchId: string;
  st: number;
  walls: { x: number; y: number; w: number; h: number; d: boolean }[];
  tanks: {
    id: string;
    team: "blue" | "red";
    k: TankEntity["kind"];
    x: number;
    y: number;
    ha: number;
    tr: number;
    a: number;
    hp: number;
    hpv: number;
    mhp: number;
    am: number;
    amv: number;
    rl: number;
    rec: number;
    sh: number;
    pw: TankPowerKind | null;
    pwt: number;
    al: boolean;
  }[];
  b: { x: number; y: number; vx: number; vy: number; team: "blue" | "red"; ex: boolean; hm: boolean }[];
  pw: { x: number; y: number; k: TankPowerKind }[];
  fx: { x: number; y: number; r: number; mr: number; c: string; a: number }[];
  kills: number;
  sb: number;
  w: "team" | "ai" | null;
};

export type TankHud = {
  stage: number;
  enemiesLeft: number;
  hostPower: TankPowerKind | null;
  hostPowerTime: number;
  guestPower: TankPowerKind | null;
  guestPowerTime: number;
  kills: number;
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const cellCenter = (c: number, r: number): [number, number] => [(c + 0.5) * CELL, (r + 0.5) * CELL];

function angleDiff(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Generates a REAL randomized corridor labyrinth via Recursive Backtracker DFS,
 * then braids a difficulty-scaled share of walls to create tactical flanking loops
 * and converts a portion into destructible brick barricades.
 */
export function generateRealMaze(stage: number, difficulty: GameDifficulty): WallBlock[] {
  // vWall[r][c] = vertical wall between cell (c, r) and (c+1, r), c in 0..MAZE_COLS-2
  const vWall: boolean[][] = Array.from({ length: MAZE_ROWS }, () => Array(MAZE_COLS - 1).fill(true));
  // hWall[r][c] = horizontal wall between cell (c, r) and (c, r+1), r in 0..MAZE_ROWS-2
  const hWall: boolean[][] = Array.from({ length: MAZE_ROWS - 1 }, () => Array(MAZE_COLS).fill(true));

  const visited: boolean[][] = Array.from({ length: MAZE_ROWS }, () => Array(MAZE_COLS).fill(false));
  const stack: [number, number][] = [[0, Math.floor(Math.random() * MAZE_ROWS)]];
  visited[stack[0][1]][stack[0][0]] = true;

  while (stack.length > 0) {
    const [cx, cy] = stack[stack.length - 1];
    const neighbors: [number, number, "v" | "h", number, number][] = [];
    if (cx > 0 && !visited[cy][cx - 1]) neighbors.push([cx - 1, cy, "v", cx - 1, cy]);
    if (cx < MAZE_COLS - 1 && !visited[cy][cx + 1]) neighbors.push([cx + 1, cy, "v", cx, cy]);
    if (cy > 0 && !visited[cy - 1][cx]) neighbors.push([cx, cy - 1, "h", cx, cy - 1]);
    if (cy < MAZE_ROWS - 1 && !visited[cy + 1][cx]) neighbors.push([cx, cy + 1, "h", cx, cy]);

    if (neighbors.length === 0) {
      stack.pop();
      continue;
    }
    const [nx, ny, kind, wx, wy] = neighbors[Math.floor(Math.random() * neighbors.length)];
    if (kind === "v") vWall[wy][wx] = false;
    else hWall[wy][wx] = false;
    visited[ny][nx] = true;
    stack.push([nx, ny]);
  }

  // Braid loops: remove a difficulty-tuned percentage of remaining internal walls so players can flank
  const braidRate =
    difficulty === "hard"
      ? Math.max(0.12, 0.2 - stage * 0.015)
      : difficulty === "medium"
        ? Math.max(0.2, 0.28 - stage * 0.015)
        : 0.36;

  for (let r = 0; r < MAZE_ROWS; r++) {
    for (let c = 0; c < MAZE_COLS - 1; c++) {
      if (vWall[r][c] && Math.random() < braidRate) vWall[r][c] = false;
    }
  }
  for (let r = 0; r < MAZE_ROWS - 1; r++) {
    for (let c = 0; c < MAZE_COLS; c++) {
      if (hWall[r][c] && Math.random() < braidRate) hWall[r][c] = false;
    }
  }

  const walls: WallBlock[] = [];
  const half = WALL_THICK / 2;

  for (let r = 0; r < MAZE_ROWS; r++) {
    for (let c = 0; c < MAZE_COLS - 1; c++) {
      if (!vWall[r][c]) continue;
      const destructible = Math.random() < 0.2;
      walls.push({
        x: (c + 1) * CELL - half,
        y: r * CELL - half * 0.5,
        w: WALL_THICK,
        h: CELL + half,
        destructible,
        hp: destructible ? 2 : 99,
      });
    }
  }
  for (let r = 0; r < MAZE_ROWS - 1; r++) {
    for (let c = 0; c < MAZE_COLS; c++) {
      if (!hWall[r][c]) continue;
      const destructible = Math.random() < 0.2;
      walls.push({
        x: c * CELL - half * 0.5,
        y: (r + 1) * CELL - half,
        w: CELL + half,
        h: WALL_THICK,
        destructible,
        hp: destructible ? 2 : 99,
      });
    }
  }
  return walls;
}

function circleRectHit(cx: number, cy: number, r: number, b: WallBlock): boolean {
  const closestX = clamp(cx, b.x, b.x + b.w);
  const closestY = clamp(cy, b.y, b.y + b.h);
  return Math.hypot(cx - closestX, cy - closestY) < r;
}

function spawnGroundPower(sim: TankSim) {
  for (let tries = 0; tries < 25; tries++) {
    const col = 1 + Math.floor(Math.random() * (MAZE_COLS - 2));
    const row = Math.floor(Math.random() * MAZE_ROWS);
    const [x, y] = cellCenter(col, row);
    if (sim.powers.some((p) => Math.hypot(p.x - x, p.y - y) < 0.16)) continue;
    const kind = ALL_POWERS[Math.floor(Math.random() * ALL_POWERS.length)];
    sim.powers.push({ id: sim.nextPowerId++, x, y, kind, life: 16 });
    return;
  }
}

function addBurst(sim: TankSim, x: number, y: number, maxR: number, color: string, maxLife = 0.28) {
  sim.bursts.push({ x, y, r: 0.008, maxR, color, life: maxLife, maxLife });
}

function makeTank(
  id: string,
  team: "blue" | "red",
  kind: TankEntity["kind"],
  x: number,
  y: number,
  angle: number,
  maxHp: number,
): TankEntity {
  return {
    id,
    team,
    kind,
    x,
    y,
    hullAngle: angle,
    treadOffset: 0,
    angle,
    hp: maxHp,
    hpVis: maxHp,
    maxHp,
    ammo: MAX_AMMO,
    ammoVis: MAX_AMMO,
    reloading: 0,
    fireCd: 0.4,
    recoil: 0,
    shieldHits: 0,
    power: null,
    powerTime: 0,
    alive: true,
    aiDir: angle,
    aiTimer: 0.8,
  };
}

function buildStage(sim: TankSim, stage: number, difficulty: GameDifficulty) {
  sim.stage = stage;
  sim.walls = generateRealMaze(stage, difficulty);
  sim.bullets = [];
  sim.powers = [];
  sim.bursts = [];
  sim.powerSpawnIn = 3.0;
  sim.stageBanner = 1.05;

  const hpBonus = difficulty === "hard" ? 1 : 0;
  const [hx, hy] = cellCenter(0, 1);
  const [gx, gy] = cellCenter(0, MAZE_ROWS - 2);
  const host = makeTank("host", "blue", "host", hx, hy, 0, 5);
  const guest = makeTank("guest", "blue", "guest", gx, gy, 0, 5);

  const enemyCells: [number, number][] = [
    [MAZE_COLS - 1, 0],
    [MAZE_COLS - 1, MAZE_ROWS - 1],
    [MAZE_COLS - 2, 2],
    [MAZE_COLS - 1, 2],
    [MAZE_COLS - 2, 0],
  ];
  const count = stage === TANK_STAGES ? 3 : 2 + Math.min(3, stage);
  const enemies: TankEntity[] = [];
  for (let i = 0; i < count; i++) {
    const [ec, er] = enemyCells[i % enemyCells.length];
    const [ex, ey] = cellCenter(ec, er);
    const isBoss = stage === TANK_STAGES && i === 0;
    const isHeavy = !isBoss && stage >= 3 && i % 2 === 0;
    const kind: TankEntity["kind"] = isBoss ? "boss" : isHeavy ? "heavy" : "scout";
    const maxHp = isBoss ? 12 + hpBonus * 2 : isHeavy ? 4 + hpBonus : 2;
    enemies.push(makeTank(`ai-${stage}-${i}`, "red", kind, ex, ey, Math.PI, maxHp));
  }

  sim.tanks = [host, guest, ...enemies];
  spawnGroundPower(sim);
}

function moveTankWithWalls(t: TankEntity, dx: number, dy: number, walls: WallBlock[]) {
  const prevX = t.x;
  const prevY = t.y;
  const nx = clamp(t.x + dx, TANK_R + 0.015, W - TANK_R - 0.015);
  if (!walls.some((w) => circleRectHit(nx, t.y, TANK_R, w))) t.x = nx;
  const ny = clamp(t.y + dy, TANK_R + 0.015, H - TANK_R - 0.015);
  if (!walls.some((w) => circleRectHit(t.x, ny, TANK_R, w))) t.y = ny;

  const moved = Math.hypot(t.x - prevX, t.y - prevY);
  if (moved > 0.0004) {
    t.treadOffset = (t.treadOffset + moved * 26) % 1;
    const targetHull = Math.atan2(dy, dx);
    t.hullAngle += angleDiff(t.hullAngle, targetHull) * 0.25;
  }
}

function hasClearLine(x1: number, y1: number, x2: number, y2: number, walls: WallBlock[], allowDestructible: boolean): boolean {
  const steps = 16;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = x1 + (x2 - x1) * t;
    const py = y1 + (y2 - y1) * t;
    for (const w of walls) {
      if (allowDestructible && w.destructible) continue;
      if (px >= w.x && px <= w.x + w.w && py >= w.y && py <= w.y + w.h) return false;
    }
  }
  return true;
}

function bulletDodgeVector(t: TankEntity, bullets: TankBullet[]): [number, number] | null {
  let bestDx = 0;
  let bestDy = 0;
  let minD = 0.26;
  for (const b of bullets) {
    if (b.shooterId === t.id && b.armTimer > 0) continue;
    const dx = t.x - b.x;
    const dy = t.y - b.y;
    const dist = Math.hypot(dx, dy);
    if (dist > minD || dist < 0.001) continue;
    const bSpd = Math.hypot(b.vx, b.vy) || 1;
    const approach = (dx * b.vx + dy * b.vy) / (dist * bSpd);
    if (approach > 0.8) {
      minD = dist;
      const perpX = -b.vy / bSpd;
      const perpY = b.vx / bSpd;
      const side = dx * perpX + dy * perpY >= 0 ? 1 : -1;
      bestDx = perpX * side;
      bestDy = perpY * side;
    }
  }
  return bestDx !== 0 || bestDy !== 0 ? [bestDx, bestDy] : null;
}

function firePlayerOrBot(sim: TankSim, t: TankEntity, baseSpeed = 0.9) {
  if (t.reloading > 0 || t.ammo <= 0) return;
  const rapid = t.power === "rapid";
  const explosive = t.power === "explosive";
  const homing = t.power === "homing";
  const triple = t.power === "triple";
  const ricochet = t.power === "ricochet";

  const speed = ricochet ? baseSpeed * 1.24 : homing ? baseSpeed * 0.78 : baseSpeed;
  // Standard shells bounce 2 times! Ricochet power-up bounces 4 times!
  const bounces = ricochet ? 4 : homing ? 0 : 2;
  const angles = triple ? [t.angle - 0.19, t.angle, t.angle + 0.19] : [t.angle];

  for (const ang of angles) {
    const mx = t.x + Math.cos(ang) * (TANK_R + 0.018);
    const my = t.y + Math.sin(ang) * (TANK_R + 0.018);
    sim.bullets.push({
      x: mx,
      y: my,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      team: t.team,
      shooterId: t.id,
      armTimer: 0.16,
      bouncedOnce: false,
      bounces,
      explosive,
      homing,
      wobblePhase: Math.random() * Math.PI * 2,
      life: homing ? 4.4 : 4.2,
    });
    addBurst(sim, mx, my, 0.025, "#e2e8f0", 0.14);
  }

  t.recoil = 1;
  t.fireCd = rapid ? 0.13 : SHOT_COOLDOWN;
  if (!rapid) {
    t.ammo -= 1;
    if (t.ammo <= 0) t.reloading = FULL_RELOAD_SEC;
  }
  playGameSound("tankFire");
}

function applyTankHit(sim: TankSim, t: TankEntity, dmg: number) {
  if (!t.alive) return;
  if (t.shieldHits > 0) {
    t.shieldHits -= 1;
    if (t.shieldHits <= 0 && t.power === "shield") t.power = null;
    addBurst(sim, t.x, t.y, 0.08, "#64d2ff", 0.25);
    playGameSound("shield");
    return;
  }
  t.hp = Math.max(0, t.hp - dmg);
  if (t.hp <= 0) {
    t.alive = false;
    if (t.team === "red") sim.kills += 1;
    addBurst(sim, t.x, t.y, 0.13, "#ff9f0a", 0.38);
    playGameSound("explode");
  } else {
    addBurst(sim, t.x, t.y, 0.06, "#ffffff", 0.22);
    playGameSound("hit");
  }
}

export const tankArenaConfig: RealtimeSimConfig<TankSim, TankSnap, TankHud> = {
  gameId: "tank-arena",
  aspect: W / H,

  createSim: ({ difficulty, matchSeq }) => {
    const sim: TankSim = {
      matchId: `tk-${matchSeq}-${Date.now()}`,
      stage: 1,
      walls: [],
      tanks: [],
      bullets: [],
      powers: [],
      bursts: [],
      powerSpawnIn: 3.0,
      nextPowerId: 1,
      kills: 0,
      stageBanner: 1.05,
      winner: null,
    };
    buildStage(sim, 1, difficulty);
    return sim;
  },

  step: (sim, dt, inputs: { host: PointerInput; guest: PointerInput }, opts) => {
    for (let i = sim.bursts.length - 1; i >= 0; i--) {
      const fx = sim.bursts[i];
      fx.life -= dt;
      fx.r = lerp(fx.maxR, 0.008, Math.max(0, fx.life / fx.maxLife));
      if (fx.life <= 0) sim.bursts.splice(i, 1);
    }

    if (sim.winner) return;
    if (sim.stageBanner > 0) {
      sim.stageBanner = Math.max(0, sim.stageBanner - dt);
      return;
    }

    sim.powerSpawnIn -= dt;
    if (sim.powerSpawnIn <= 0 && sim.powers.length < 3) {
      sim.powerSpawnIn = 5.2 + Math.random() * 3.8;
      spawnGroundPower(sim);
      if (Math.random() < 0.35 && sim.powers.length < 3) spawnGroundPower(sim);
    }
    for (let i = sim.powers.length - 1; i >= 0; i--) {
      sim.powers[i].life -= dt;
      if (sim.powers[i].life <= 0) sim.powers.splice(i, 1);
    }

    const enemies = sim.tanks.filter((t) => t.team === "red" && t.alive);
    const allies = sim.tanks.filter((t) => t.team === "blue" && t.alive);

    for (const t of sim.tanks) {
      t.hpVis = lerp(t.hpVis, t.hp, Math.min(1, dt * 11));
      t.ammoVis = lerp(t.ammoVis, t.ammo, Math.min(1, dt * 14));
      t.recoil = Math.max(0, t.recoil - dt * 5.5);
      t.fireCd = Math.max(0, t.fireCd - dt);
      if (t.reloading > 0) {
        t.reloading = Math.max(0, t.reloading - dt);
        if (t.reloading === 0) t.ammo = MAX_AMMO;
      }
      if (t.powerTime > 0) {
        t.powerTime = Math.max(0, t.powerTime - dt);
        if (t.powerTime === 0) {
          if (t.power === "shield") t.shieldHits = 0;
          t.power = null;
        }
      }
    }

    // Collect ground power-ups
    for (const t of allies) {
      for (let pi = sim.powers.length - 1; pi >= 0; pi--) {
        const p = sim.powers[pi];
        if (Math.hypot(t.x - p.x, t.y - p.y) < TANK_R + 0.036) {
          sim.powers.splice(pi, 1);
          const meta = POWER_META[p.kind];
          t.power = p.kind;
          t.powerTime = meta.duration;
          if (p.kind === "shield") t.shieldHits = 2;
          if (p.kind === "rapid") {
            t.ammo = MAX_AMMO;
            t.reloading = 0;
          }
          if (p.kind === "ricochet") t.hp = Math.min(t.maxHp, t.hp + 1);
          addBurst(sim, p.x, p.y, 0.075, meta.color, 0.3);
          playGameSound("powerup");
        }
      }
    }

    // Host & Guest controls
    for (const [idx, inp, isAiAlly] of [
      [0, inputs.host, false],
      [1, inputs.guest, !opts.connected],
    ] as const) {
      const tank = sim.tanks[idx];
      if (!tank || !tank.alive) continue;
      const moveSpeed = tank.power === "speed" ? 0.46 : 0.31;

      if (!isAiAlly) {
        const mx = inp.mx ?? 0;
        const my = inp.my ?? 0;
        const mag = Math.hypot(mx, my);
        if (mag > 0.01) {
          moveTankWithWalls(tank, (mx / mag) * moveSpeed * dt, (my / mag) * moveSpeed * dt, sim.walls);
        }
        tank.angle = Math.atan2(inp.y * H - tank.y, inp.x * W - tank.x);
        if ((inp.down || inp.special) && tank.fireCd <= 0 && tank.reloading <= 0 && tank.ammo > 0) {
          firePlayerOrBot(sim, tank, 0.92);
        }
      } else if (enemies.length > 0) {
        const target = enemies[0];
        tank.angle = Math.atan2(target.y - tank.y, target.x - tank.x);
        const dodge = bulletDodgeVector(tank, sim.bullets);
        if (dodge) {
          moveTankWithWalls(tank, dodge[0] * 0.27 * dt, dodge[1] * 0.27 * dt, sim.walls);
        } else {
          tank.aiTimer -= dt;
          if (tank.aiTimer <= 0) {
            tank.aiTimer = 1.0;
            // Pick an open cardinal corridor direction in the maze
            const dirs = [0, Math.PI / 2, Math.PI, -Math.PI / 2].filter((a) =>
              hasClearLine(tank.x, tank.y, tank.x + Math.cos(a) * 0.14, tank.y + Math.sin(a) * 0.14, sim.walls, false),
            );
            tank.aiDir = dirs.length > 0 ? dirs[Math.floor(Math.random() * dirs.length)] : Math.random() * Math.PI * 2;
          }
          moveTankWithWalls(tank, Math.cos(tank.aiDir) * 0.22 * dt, Math.sin(tank.aiDir) * 0.22 * dt, sim.walls);
        }
        if (
          tank.fireCd <= 0 &&
          tank.reloading <= 0 &&
          hasClearLine(tank.x, tank.y, target.x, target.y, sim.walls, true)
        ) {
          firePlayerOrBot(sim, tank, 0.86);
          tank.fireCd = 0.78;
        }
      }
    }

    // Enemy AI navigating corridors cleanly + bullet dodge + bank shots
    const fireInterval = opts.difficulty === "hard" ? 1.05 : opts.difficulty === "medium" ? 1.45 : 2.0;
    for (const e of enemies) {
      e.aiTimer -= dt;
      const eSpd = (e.kind === "scout" ? 0.24 : e.kind === "boss" ? 0.15 : 0.18) * (opts.difficulty === "hard" ? 1.12 : 1);
      const dodge = opts.difficulty !== "easy" ? bulletDodgeVector(e, sim.bullets) : null;

      if (dodge) {
        moveTankWithWalls(e, dodge[0] * eSpd * 1.25 * dt, dodge[1] * eSpd * 1.25 * dt, sim.walls);
      } else {
        const aheadBlocked = !hasClearLine(
          e.x,
          e.y,
          e.x + Math.cos(e.aiDir) * 0.085,
          e.y + Math.sin(e.aiDir) * 0.085,
          sim.walls,
          false,
        );
        if (e.aiTimer <= 0 || aheadBlocked) {
          e.aiTimer = 0.75 + Math.random() * 1.0;
          const cardinals = [0, Math.PI / 2, Math.PI, -Math.PI / 2].filter((a) =>
            hasClearLine(e.x, e.y, e.x + Math.cos(a) * 0.12, e.y + Math.sin(a) * 0.12, sim.walls, false),
          );
          if (cardinals.length > 0 && allies.length > 0) {
            const tgt = allies[0];
            // Bias slightly toward player's corridor
            const toward = Math.atan2(tgt.y - e.y, tgt.x - e.x);
            cardinals.sort((a, b) => Math.abs(angleDiff(a, toward)) - Math.abs(angleDiff(b, toward)));
            e.aiDir = Math.random() < 0.65 ? cardinals[0] : cardinals[Math.floor(Math.random() * cardinals.length)];
          } else {
            e.aiDir = Math.random() * Math.PI * 2;
          }
        }
        moveTankWithWalls(e, Math.cos(e.aiDir) * eSpd * dt, Math.sin(e.aiDir) * eSpd * dt, sim.walls);
      }

      if (allies.length > 0) {
        const nearest = [...allies].sort(
          (a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y),
        )[0];
        const directClear = hasClearLine(e.x, e.y, nearest.x, nearest.y, sim.walls, true);
        const barrelClear = hasClearLine(
          e.x,
          e.y,
          e.x + Math.cos(Math.atan2(nearest.y - e.y, nearest.x - e.x)) * 0.09,
          e.y + Math.sin(Math.atan2(nearest.y - e.y, nearest.x - e.x)) * 0.09,
          sim.walls,
          false,
        );
        e.angle = Math.atan2(nearest.y - e.y, nearest.x - e.x);
        if (directClear && barrelClear && e.fireCd <= 0 && e.reloading <= 0) {
          firePlayerOrBot(sim, e, e.kind === "boss" ? 0.88 : 0.76);
          e.fireCd = e.kind === "boss" ? fireInterval * 0.6 : fireInterval;
        }
      }
    }

    // Step Bullets (2 bounces + self-damage once armed or bounced!)
    for (let bi = sim.bullets.length - 1; bi >= 0; bi--) {
      const b = sim.bullets[bi];
      b.life -= dt;
      b.armTimer = Math.max(0, b.armTimer - dt);
      if (b.life <= 0) {
        addBurst(sim, b.x, b.y, 0.04, b.team === "blue" ? "#64d2ff" : "#ffd60a", 0.24);
        sim.bullets.splice(bi, 1);
        continue;
      }

      if (b.homing) {
        b.wobblePhase += dt * 7.5;
        const targets = b.team === "blue" ? enemies : allies;
        if (targets.length > 0) {
          const tgt = [...targets].sort(
            (a, c) => Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y),
          )[0];
          const curAng = Math.atan2(b.vy, b.vx);
          const spd = Math.hypot(b.vx, b.vy);
          const desired = Math.atan2(tgt.y - b.y, tgt.x - b.x) + Math.sin(b.wobblePhase) * 0.14;
          const maxTurn = 2.4 * dt;
          const nextAng = curAng + clamp(angleDiff(curAng, desired), -maxTurn, maxTurn);
          b.vx = Math.cos(nextAng) * spd;
          b.vy = Math.sin(nextAng) * spd;
        }
      }

      const nx = b.x + b.vx * dt;
      const ny = b.y + b.vy * dt;
      const burstCol = b.explosive ? "#ff453a" : b.homing ? "#bf5af2" : b.team === "blue" ? "#64d2ff" : "#ffd60a";

      const detonateSplash = (ex: number, ey: number) => {
        if (!b.explosive) return;
        addBurst(sim, ex, ey, 0.15, "#ff453a", 0.34);
        playGameSound("explode");
        for (const t of sim.tanks) {
          if (!t.alive) continue;
          const canHurt = t.team !== b.team || (t.id === b.shooterId && (b.armTimer <= 0 || b.bouncedOnce));
          if (canHurt && Math.hypot(t.x - ex, t.y - ey) < 0.15) {
            applyTankHit(sim, t, 1);
          }
        }
        for (let wi = sim.walls.length - 1; wi >= 0; wi--) {
          if (sim.walls[wi].destructible && circleRectHit(ex, ey, 0.12, sim.walls[wi])) {
            sim.walls.splice(wi, 1);
          }
        }
      };

      let bounced = false;
      if (nx < BULLET_R || nx > W - BULLET_R) {
        if (b.bounces > 0) {
          b.vx = -b.vx;
          b.bounces--;
          b.bouncedOnce = true;
          b.armTimer = 0;
          bounced = true;
          addBurst(sim, clamp(nx, 0.01, W - 0.01), b.y, 0.028, burstCol, 0.18);
          playGameSound("tankBounce");
        } else {
          addBurst(sim, clamp(nx, 0.01, W - 0.01), b.y, 0.045, burstCol, 0.24);
          detonateSplash(b.x, b.y);
          sim.bullets.splice(bi, 1);
          continue;
        }
      }
      if (ny < BULLET_R || ny > H - BULLET_R) {
        if (b.bounces > 0) {
          b.vy = -b.vy;
          b.bounces--;
          b.bouncedOnce = true;
          b.armTimer = 0;
          bounced = true;
          addBurst(sim, b.x, clamp(ny, 0.01, H - 0.01), 0.028, burstCol, 0.18);
          playGameSound("tankBounce");
        } else {
          addBurst(sim, b.x, clamp(ny, 0.01, H - 0.01), 0.045, burstCol, 0.24);
          detonateSplash(b.x, b.y);
          sim.bullets.splice(bi, 1);
          continue;
        }
      }

      let hitWall = false;
      for (let wi = sim.walls.length - 1; wi >= 0; wi--) {
        const wall = sim.walls[wi];
        if (circleRectHit(nx, ny, BULLET_R, wall)) {
          hitWall = true;
          if (wall.destructible) {
            wall.hp -= b.explosive ? 2 : 1;
            addBurst(sim, nx, ny, 0.05, "#ff9f0a", 0.24);
            if (wall.hp <= 0) {
              sim.walls.splice(wi, 1);
              playGameSound("explode");
            } else {
              playGameSound("hit");
            }
            detonateSplash(nx, ny);
            sim.bullets.splice(bi, 1);
          } else if (b.bounces > 0) {
            const hitX = circleRectHit(nx, b.y, BULLET_R, wall);
            if (hitX) b.vx = -b.vx;
            else b.vy = -b.vy;
            b.bounces--;
            b.bouncedOnce = true;
            b.armTimer = 0;
            bounced = true;
            addBurst(sim, b.x, b.y, 0.028, burstCol, 0.18);
            playGameSound("tankBounce");
          } else {
            addBurst(sim, b.x, b.y, 0.048, burstCol, 0.24);
            detonateSplash(b.x, b.y);
            sim.bullets.splice(bi, 1);
          }
          break;
        }
      }
      if (hitWall && !bounced) continue;
      if (!bounced) {
        b.x = nx;
        b.y = ny;
      }

      // Tank hit detection — enemies AND own bouncing shells can hit you!
      for (const t of sim.tanks) {
        if (!t.alive) continue;
        const isSelf = t.id === b.shooterId;
        const isFriendlyOther = !isSelf && t.team === b.team;
        if (isFriendlyOther) continue;
        if (isSelf && b.armTimer > 0 && !b.bouncedOnce) continue;

        const r = t.kind === "boss" ? TANK_R * 1.38 : TANK_R;
        if (Math.hypot(b.x - t.x, b.y - t.y) < r + BULLET_R) {
          applyTankHit(sim, t, b.explosive ? 2 : 1);
          detonateSplash(b.x, b.y);
          sim.bullets.splice(bi, 1);
          break;
        }
      }
    }

    const blueAlive = sim.tanks.some((t) => t.team === "blue" && t.alive);
    if (!blueAlive) {
      sim.winner = "ai";
      return;
    }
    const redAlive = sim.tanks.some((t) => t.team === "red" && t.alive);
    if (!redAlive) {
      if (sim.stage >= TANK_STAGES) sim.winner = "team";
      else {
        playGameSound("combo");
        buildStage(sim, sim.stage + 1, opts.difficulty);
      }
    }
  },

  toSnapshot: (sim) => ({
    matchId: sim.matchId,
    st: sim.stage,
    walls: sim.walls.map((w) => ({ x: w.x, y: w.y, w: w.w, h: w.h, d: w.destructible })),
    tanks: sim.tanks.map((t) => ({
      id: t.id,
      team: t.team,
      k: t.kind,
      x: t.x,
      y: t.y,
      ha: t.hullAngle,
      tr: t.treadOffset,
      a: t.angle,
      hp: t.hp,
      hpv: t.hpVis,
      mhp: t.maxHp,
      am: t.ammo,
      amv: t.ammoVis,
      rl: t.reloading / FULL_RELOAD_SEC,
      rec: t.recoil,
      sh: t.shieldHits,
      pw: t.power,
      pwt: t.powerTime,
      al: t.alive,
    })),
    b: sim.bullets.map((b) => ({
      x: b.x,
      y: b.y,
      vx: b.vx,
      vy: b.vy,
      team: b.team,
      ex: b.explosive,
      hm: b.homing,
    })),
    pw: sim.powers.map((p) => ({ x: p.x, y: p.y, k: p.kind })),
    fx: sim.bursts.map((f) => ({ x: f.x, y: f.y, r: f.r, mr: f.maxR, c: f.color, a: Math.max(0, f.life / f.maxLife) })),
    kills: sim.kills,
    sb: sim.stageBanner,
    w: sim.winner,
  }),

  render: (ctx, snap, { w, h }, role) => {
    const sx = w / W;
    const sy = h / H;
    const s = Math.min(sx, sy);

    ctx.clearRect(0, 0, w, h);

    // Subtle embedded tactical labyrinth floor
    ctx.fillStyle = "rgba(22, 25, 31, 0.62)";
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, 6);
    ctx.fill();

    // Cell floor tiles subtly marking maze corridors
    for (let r = 0; r < MAZE_ROWS; r++) {
      for (let c = 0; c < MAZE_COLS; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? "rgba(255,255,255,0.018)" : "rgba(0,0,0,0.06)";
        ctx.fillRect(c * CELL * sx, r * CELL * sy, CELL * sx, CELL * sy);
      }
    }

    // 2.5D Labyrinth Walls with cast drop shadow & top bevel
    const depth = 5;
    for (const wall of snap.walls) {
      const wx = wall.x * sx;
      const wy = wall.y * sy;
      const ww = wall.w * sx;
      const wh = wall.h * sy;

      ctx.fillStyle = "rgba(0,0,0,0.42)";
      ctx.beginPath();
      ctx.roundRect(wx + 3, wy + 5, ww, wh, 3);
      ctx.fill();

      ctx.fillStyle = wall.d ? "#4a301c" : "#1c222c";
      ctx.beginPath();
      ctx.roundRect(wx, wy, ww, wh, 3);
      ctx.fill();

      ctx.fillStyle = wall.d ? "#734b2c" : "#313a4a";
      ctx.beginPath();
      ctx.roundRect(wx, wy - 1, ww, Math.max(3, wh - depth), 3);
      ctx.fill();
      ctx.strokeStyle = wall.d ? "rgba(255,204,148,0.25)" : "rgba(255,255,255,0.12)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Ground Power-Ups
    for (const p of snap.pw) {
      const meta = POWER_META[p.k];
      const px = p.x * sx;
      const py = p.y * sy;
      const pr = 13;
      ctx.fillStyle = "rgba(0,0,0,0.42)";
      ctx.beginPath();
      ctx.ellipse(px, py + 8, pr * 0.9, pr * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = `${meta.color}28`;
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(px - pr, py - pr, pr * 2, pr * 2, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.font = "700 12px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(meta.short, px, py + 0.5);
    }

    // Soft Fading Shell & Explosion Bursts
    for (const fx of snap.fx) {
      ctx.save();
      ctx.globalAlpha = fx.a * 0.85;
      ctx.strokeStyle = fx.c;
      ctx.lineWidth = Math.max(1.4, 3.6 * fx.a);
      ctx.beginPath();
      ctx.arc(fx.x * sx, fx.y * sy, fx.r * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = fx.c;
      ctx.globalAlpha = fx.a * 0.24;
      ctx.fill();
      ctx.restore();
    }

    // Sweet, Realistic Miniature Tanks (animated treads, beveled armor, headlights, domed turret!)
    for (const t of snap.tanks) {
      if (!t.al) continue;
      const tx = t.x * sx;
      const ty = t.y * sy;
      const r = (t.k === "boss" ? TANK_R * 1.38 : TANK_R) * s;
      const isMe = (role === "host" && t.id === "host") || (role === "guest" && t.id === "guest");
      const paintLight =
        t.team === "blue"
          ? t.id === "host"
            ? "#4da6ff"
            : "#5ce07d"
          : t.k === "boss"
            ? "#d180ff"
            : t.k === "heavy"
              ? "#ffb84d"
              : "#ff6b63";
      const paintDark =
        t.team === "blue"
          ? t.id === "host"
            ? "#0055b3"
            : "#198038"
          : t.k === "boss"
            ? "#6e22a3"
            : t.k === "heavy"
              ? "#9c5700"
              : "#a61c17";

      // Soft ground shadow
      ctx.fillStyle = "rgba(0,0,0,0.48)";
      ctx.beginPath();
      ctx.ellipse(tx + 2, ty + 4, r * 1.15, r * 0.95, 0, 0, Math.PI * 2);
      ctx.fill();

      // Active Energy Shield
      if (t.sh > 0) {
        ctx.strokeStyle = "rgba(100, 210, 255, 0.8)";
        ctx.fillStyle = "rgba(100, 210, 255, 0.12)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(tx, ty, r * 1.44, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Hull + Animated Rubber Treads + Warm Headlights
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(t.ha);

      // Soft headlight beams ahead of the tank
      const hl = ctx.createLinearGradient(r * 0.8, 0, r * 2.1, 0);
      hl.addColorStop(0, "rgba(255, 245, 210, 0.2)");
      hl.addColorStop(1, "rgba(255, 245, 210, 0)");
      ctx.fillStyle = hl;
      ctx.beginPath();
      ctx.moveTo(r * 0.85, -r * 0.45);
      ctx.lineTo(r * 2.0, -r * 0.9);
      ctx.lineTo(r * 2.0, r * 0.9);
      ctx.lineTo(r * 0.85, r * 0.45);
      ctx.closePath();
      ctx.fill();

      // Left & Right Rubber Tracks with animated tread links
      for (const side of [-1, 1]) {
        const trackY = side < 0 ? -r * 0.98 : r * 0.54;
        ctx.fillStyle = "#161a21";
        ctx.strokeStyle = "#0a0c10";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(-r * 1.06, trackY, r * 2.12, r * 0.44, 4);
        ctx.fill();
        ctx.stroke();

        // Moving tread cleats
        ctx.strokeStyle = "rgba(255,255,255,0.16)";
        ctx.lineWidth = 1.4;
        const step = r * 0.36;
        const offset = (t.tr % 1) * step;
        for (let lx = -r * 0.9 + offset; lx < r * 0.95; lx += step) {
          ctx.beginPath();
          ctx.moveTo(lx, trackY + 1.5);
          ctx.lineTo(lx, trackY + r * 0.44 - 1.5);
          ctx.stroke();
        }
      }

      // Sculpted Rounded Hull Body
      const hullGrad = ctx.createLinearGradient(-r, -r * 0.7, r, r * 0.7);
      hullGrad.addColorStop(0, paintLight);
      hullGrad.addColorStop(1, paintDark);
      ctx.fillStyle = hullGrad;
      ctx.strokeStyle = isMe ? "rgba(255,255,255,0.85)" : "rgba(0,0,0,0.45)";
      ctx.lineWidth = isMe ? 1.8 : 1.2;
      ctx.beginPath();
      ctx.roundRect(-r * 0.92, -r * 0.68, r * 1.84, r * 1.36, 6);
      ctx.fill();
      ctx.stroke();

      // Rear engine louver vents
      ctx.strokeStyle = "rgba(0,0,0,0.35)";
      ctx.lineWidth = 1.3;
      for (const vx of [-r * 0.74, -r * 0.58]) {
        ctx.beginPath();
        ctx.moveTo(vx, -r * 0.38);
        ctx.lineTo(vx, r * 0.38);
        ctx.stroke();
      }
      // Cute front headlight lenses
      ctx.fillStyle = "#fff7cc";
      ctx.beginPath();
      ctx.arc(r * 0.8, -r * 0.4, 2.2, 0, Math.PI * 2);
      ctx.arc(r * 0.8, r * 0.4, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Domed Miniature Turret + Recoiling Cannon + Hatch
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(t.a);
      const kick = t.rec * 4.5;

      // Cannon barrel with metallic sheen & muzzle brake
      const barrelGrad = ctx.createLinearGradient(0, -3.5, 0, 3.5);
      barrelGrad.addColorStop(0, "#d1d9e6");
      barrelGrad.addColorStop(0.5, paintLight);
      barrelGrad.addColorStop(1, paintDark);
      ctx.fillStyle = barrelGrad;
      ctx.beginPath();
      ctx.roundRect(r * 0.18 - kick, -3.1, r * 1.16, 6.2, 2.5);
      ctx.fill();
      ctx.fillStyle = "#2b323e";
      ctx.beginPath();
      ctx.roundRect(r * 1.18 - kick, -4.1, 4.5, 8.2, 1.5);
      ctx.fill();

      // Rounded Domed Turret Cupola
      const domeGrad = ctx.createRadialGradient(-r * 0.18 - kick * 0.3, -r * 0.18, r * 0.08, -kick * 0.3, 0, r * 0.62);
      domeGrad.addColorStop(0, "#ffffff");
      domeGrad.addColorStop(0.28, paintLight);
      domeGrad.addColorStop(1, paintDark);
      ctx.fillStyle = domeGrad;
      ctx.strokeStyle = "rgba(0,0,0,0.4)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(-kick * 0.3, 0, r * 0.56, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Cute commander hatch lid
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.beginPath();
      ctx.arc(-r * 0.12 - kick * 0.3, -r * 0.08, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Animated HP Bar ABOVE Tank
      const barW = Math.max(28, r * 2.2);
      const hpY = ty - r - 11;
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.beginPath();
      ctx.roundRect(tx - barW / 2, hpY, barW, 4.2, 2);
      ctx.fill();
      ctx.fillStyle = paintLight;
      ctx.beginPath();
      ctx.roundRect(tx - barW / 2, hpY, barW * clamp(t.hpv / Math.max(1, t.mhp), 0, 1), 4.2, 2);
      ctx.fill();

      // 5 Animated Shell Pips BELOW Player Tanks
      if (t.team === "blue") {
        const pipY = ty + r + 7;
        const pipGap = 6.2;
        const startX = tx - ((MAX_AMMO - 1) * pipGap) / 2;
        if (t.rl > 0) {
          ctx.fillStyle = "rgba(255,255,255,0.12)";
          ctx.beginPath();
          ctx.roundRect(tx - barW / 2, pipY, barW, 3.5, 2);
          ctx.fill();
          ctx.fillStyle = "#ffd60a";
          ctx.beginPath();
          ctx.roundRect(tx - barW / 2, pipY, barW * (1 - t.rl), 3.5, 2);
          ctx.fill();
        } else {
          for (let i = 0; i < MAX_AMMO; i++) {
            const fillRatio = clamp(t.amv - i, 0, 1);
            const px = startX + i * pipGap;
            ctx.fillStyle = "rgba(255,255,255,0.14)";
            ctx.beginPath();
            ctx.roundRect(px - 2, pipY, 4, 5.5, 1.5);
            ctx.fill();
            if (fillRatio > 0.05) {
              ctx.fillStyle = t.pw ? POWER_META[t.pw].color : "#e6e8eb";
              const fh = 5.5 * fillRatio;
              ctx.beginPath();
              ctx.roundRect(px - 2, pipY + (5.5 - fh), 4, fh, 1.5);
              ctx.fill();
            }
          }
        }
      }
    }

    // Modern Sleek Projectiles
    for (const b of snap.b) {
      const ang = Math.atan2(b.vy, b.vx);
      const bx = b.x * sx;
      const by = b.y * sy;
      const col = b.ex ? "#ff453a" : b.hm ? "#bf5af2" : b.team === "blue" ? "#64d2ff" : "#ffd60a";
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(ang);
      const tail = ctx.createLinearGradient(-15, 0, 4, 0);
      tail.addColorStop(0, "rgba(255,255,255,0)");
      tail.addColorStop(1, col);
      ctx.strokeStyle = tail;
      ctx.lineWidth = b.ex ? 5 : 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-13, 0);
      ctx.lineTo(2, 0);
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(3, 0, b.ex ? 5.2 : 4, b.ex ? 3 : 2.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (snap.sb > 0.1) {
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#f8fafc";
      ctx.font = `700 ${Math.round(h * 0.075)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        snap.st === TANK_STAGES ? "FİNAL LABİRENT · BOSS TANK" : `LABİRENT ${snap.st}/${TANK_STAGES}`,
        w / 2,
        h / 2,
      );
    }
  },

  getHud: (snap) => ({
    stage: snap.st,
    enemiesLeft: snap.tanks.filter((t) => t.team === "red" && t.al).length,
    hostPower: snap.tanks[0]?.pw ?? null,
    hostPowerTime: Math.ceil(snap.tanks[0]?.pwt ?? 0),
    guestPower: snap.tanks[1]?.pw ?? null,
    guestPowerTime: Math.ceil(snap.tanks[1]?.pwt ?? 0),
    kills: snap.kills,
  }),

  getResult: (snap): MatchResult | null => {
    if (!snap.w) return null;
    const won = snap.w === "team";
    return {
      matchId: snap.matchId,
      outcome: won ? "team" : "ai",
      title: won ? "Tüm Labirentler Temizlendi!" : "Takım Tankları Düştü!",
      subtitle: won
        ? `${TANK_STAGES} labirent bölümü geçildi (${snap.kills} imha)`
        : `Labirent ${snap.st}/${TANK_STAGES} · ${snap.kills} imha`,
    };
  },
};
