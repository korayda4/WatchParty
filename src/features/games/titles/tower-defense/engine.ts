import type { GameDifficulty, MatchResult } from "../../contracts";
import { playGameSound } from "../../sound";

export const TD_W = 1.6;
export const TD_H = 1.0;
export const TD_MAX_WAVES = 10;

export type TowerKind = "laser" | "cannon" | "frost" | "sniper";

export type TowerSpec = {
  kind: TowerKind;
  name: string;
  cost: number;
  range: number;
  damage: number;
  fireRate: number;
  splash: number;
  slow: number;
  color: string;
  desc: string;
};

export const TOWER_SPECS: Record<TowerKind, TowerSpec> = {
  laser: {
    kind: "laser",
    name: "Lazer",
    cost: 50,
    range: 0.27,
    damage: 15,
    fireRate: 2.35,
    splash: 0,
    slow: 1,
    color: "#0a84ff",
    desc: "Hızlı ateş",
  },
  cannon: {
    kind: "cannon",
    name: "Topçu",
    cost: 80,
    range: 0.27,
    damage: 30,
    fireRate: 0.88,
    splash: 0.125,
    slow: 1,
    color: "#ff9f0a",
    desc: "Alan hasarı",
  },
  frost: {
    kind: "frost",
    name: "Buz",
    cost: 70,
    range: 0.26,
    damage: 10,
    fireRate: 1.4,
    splash: 0.1,
    slow: 0.5,
    color: "#64d2ff",
    desc: "Yavaşlatır",
  },
  sniper: {
    kind: "sniper",
    name: "Nişancı",
    cost: 100,
    range: 0.5,
    damage: 66,
    fireRate: 0.58,
    splash: 0,
    slow: 1,
    color: "#bf5af2",
    desc: "Uzun menzil",
  },
};

export const TD_PATH: { x: number; y: number }[] = [
  { x: 0.04, y: 0.24 },
  { x: 0.34, y: 0.24 },
  { x: 0.34, y: 0.78 },
  { x: 0.76, y: 0.78 },
  { x: 0.76, y: 0.22 },
  { x: 1.18, y: 0.22 },
  { x: 1.18, y: 0.74 },
  { x: 1.54, y: 0.74 },
];

export const TD_PLOTS: { id: number; x: number; y: number }[] = [
  { id: 0, x: 0.19, y: 0.42 },
  { id: 1, x: 0.21, y: 0.68 },
  { id: 2, x: 0.48, y: 0.26 },
  { id: 3, x: 0.55, y: 0.52 },
  { id: 4, x: 0.55, y: 0.91 },
  { id: 5, x: 0.96, y: 0.38 },
  { id: 6, x: 0.96, y: 0.65 },
  { id: 7, x: 0.96, y: 0.89 },
  { id: 8, x: 1.35, y: 0.24 },
  { id: 9, x: 1.35, y: 0.52 },
  { id: 10, x: 0.61, y: 0.1 },
  { id: 11, x: 1.02, y: 0.1 },
];

export type PlacedTower = {
  plotId: number;
  kind: TowerKind;
  level: number;
  cooldown: number;
  angle: number;
  recoil: number;
};

export type TdEnemyKind = "runner" | "soldier" | "armored" | "healer" | "boss";

export type TdEnemy = {
  id: number;
  kind: TdEnemyKind;
  x: number;
  y: number;
  seg: number;
  hp: number;
  maxHp: number;
  speed: number;
  reward: number;
  slowTimer: number;
  slowFactor: number;
  healCd: number;
  bobPhase: number;
};

export type TdBeam = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  life: number;
  splash?: number;
};

export type GoldPop = { x: number; y: number; text: string; color: string; life: number };

export type TdSim = {
  matchId: string;
  gold: number;
  lives: number;
  wave: number;
  waveActive: boolean;
  /** Automatic countdown until the next wave launches (gives players prep time!). */
  nextWaveIn: number;
  spawnQueue: TdEnemyKind[];
  spawnTimer: number;
  towers: PlacedTower[];
  enemies: TdEnemy[];
  beams: TdBeam[];
  pops: GoldPop[];
  nextEnemyId: number;
  kills: number;
  winner: "team" | "ai" | null;
};

export type TdSnap = {
  matchId: string;
  gold: number;
  lives: number;
  wave: number;
  wa: boolean;
  nwi: number;
  towers: { pid: number; k: TowerKind; lv: number; a: number; rec: number }[];
  enemies: { x: number; y: number; k: TdEnemyKind; hp: number; mhp: number; sl: boolean; bob: number }[];
  beams: { x1: number; y1: number; x2: number; y2: number; c: string; sp?: number }[];
  pops: { x: number; y: number; t: string; c: string; l: number }[];
  kills: number;
  w: "team" | "ai" | null;
};

export type TdAction =
  | { type: "build"; plotId: number; kind: TowerKind }
  | { type: "upgrade"; plotId: number }
  | { type: "sell"; plotId: number }
  | { type: "start-wave" };

export function upgradeCost(kind: TowerKind, level: number): number {
  return Math.round(TOWER_SPECS[kind].cost * (level === 1 ? 0.85 : 1.35));
}

export function sellValue(kind: TowerKind, level: number): number {
  const invested =
    TOWER_SPECS[kind].cost +
    (level >= 2 ? upgradeCost(kind, 1) : 0) +
    (level >= 3 ? upgradeCost(kind, 2) : 0);
  return Math.round(invested * 0.72);
}

function buildWaveQueue(wave: number): TdEnemyKind[] {
  const q: TdEnemyKind[] = [];
  const count = 6 + wave * 2;
  for (let i = 0; i < count; i++) {
    if (wave >= 4 && i % 5 === 2) q.push("healer");
    else if (wave >= 3 && i % 4 === 0) q.push("armored");
    else if (wave >= 2 && i % 3 === 1) q.push("runner");
    else q.push("soldier");
  }
  if (wave === 5 || wave === TD_MAX_WAVES) q.push("boss");
  return q;
}

function launchNextWave(sim: TdSim, earlyBonus = false) {
  if (sim.waveActive || sim.wave >= TD_MAX_WAVES) return;
  if (earlyBonus && sim.wave > 0) {
    sim.gold += 15;
    sim.pops.push({ x: TD_PATH[0].x + 0.08, y: TD_PATH[0].y - 0.06, text: "+15g", color: "#ffd60a", life: 1.0 });
  }
  sim.wave += 1;
  sim.waveActive = true;
  sim.nextWaveIn = 0;
  sim.spawnQueue = buildWaveQueue(sim.wave);
  sim.spawnTimer = 0.25;
  playGameSound("tick");
}

export function createTdSim(matchSeq: number): TdSim {
  return {
    matchId: `td-${matchSeq}-${Date.now()}`,
    gold: 175,
    lives: 20,
    wave: 0,
    waveActive: false,
    nextWaveIn: 9.0, // Players get 9 seconds to place opening towers, then wave 1 auto-starts!
    spawnQueue: [],
    spawnTimer: 0,
    towers: [],
    enemies: [],
    beams: [],
    pops: [],
    nextEnemyId: 1,
    kills: 0,
    winner: null,
  };
}

export function applyTdAction(sim: TdSim, action: TdAction) {
  if (sim.winner) return;

  if (action.type === "start-wave") {
    launchNextWave(sim, true);
    return;
  }

  if (action.type === "build") {
    if (!TD_PLOTS.some((p) => p.id === action.plotId)) return;
    if (sim.towers.some((t) => t.plotId === action.plotId)) return;
    const spec = TOWER_SPECS[action.kind];
    if (!spec || sim.gold < spec.cost) return;
    sim.gold -= spec.cost;
    sim.towers.push({ plotId: action.plotId, kind: action.kind, level: 1, cooldown: 0, angle: 0, recoil: 0 });
    playGameSound("click");
    return;
  }

  if (action.type === "upgrade") {
    const t = sim.towers.find((x) => x.plotId === action.plotId);
    if (!t || t.level >= 3) return;
    const cost = upgradeCost(t.kind, t.level);
    if (sim.gold < cost) return;
    sim.gold -= cost;
    t.level += 1;
    playGameSound("powerup");
    return;
  }

  if (action.type === "sell") {
    const idx = sim.towers.findIndex((x) => x.plotId === action.plotId);
    if (idx < 0) return;
    const t = sim.towers[idx];
    sim.gold += sellValue(t.kind, t.level);
    sim.towers.splice(idx, 1);
    playGameSound("click");
  }
}

export function stepTdSim(sim: TdSim, dt: number, difficulty: GameDifficulty) {
  if (sim.winner) return;

  for (let i = sim.beams.length - 1; i >= 0; i--) {
    sim.beams[i].life -= dt;
    if (sim.beams[i].life <= 0) sim.beams.splice(i, 1);
  }
  for (let i = sim.pops.length - 1; i >= 0; i--) {
    sim.pops[i].y -= dt * 0.06;
    sim.pops[i].life -= dt;
    if (sim.pops[i].life <= 0) sim.pops.splice(i, 1);
  }

  // Auto-wave intermission countdown
  if (!sim.waveActive && sim.wave < TD_MAX_WAVES) {
    sim.nextWaveIn -= dt;
    if (sim.nextWaveIn <= 0) {
      launchNextWave(sim, false);
    }
  }

  // Spawn wave enemies
  if (sim.waveActive && sim.spawnQueue.length > 0) {
    sim.spawnTimer -= dt;
    if (sim.spawnTimer <= 0) {
      const kind = sim.spawnQueue.shift()!;
      sim.spawnTimer = kind === "boss" ? 1.5 : Math.max(0.4, 0.9 - sim.wave * 0.045);
      const hpScale =
        (1 + (sim.wave - 1) * 0.24) * (difficulty === "hard" ? 1.2 : difficulty === "easy" ? 0.82 : 1);
      const base: Record<TdEnemyKind, { hp: number; spd: number; reward: number }> = {
        soldier: { hp: 46, spd: 0.145, reward: 14 },
        runner: { hp: 30, spd: 0.23, reward: 15 },
        armored: { hp: 112, spd: 0.098, reward: 22 },
        healer: { hp: 62, spd: 0.125, reward: 25 },
        boss: { hp: 440, spd: 0.08, reward: 100 },
      };
      const st = base[kind];
      const maxHp = Math.round(st.hp * hpScale);
      sim.enemies.push({
        id: sim.nextEnemyId++,
        kind,
        x: TD_PATH[0].x,
        y: TD_PATH[0].y,
        seg: 1,
        hp: maxHp,
        maxHp,
        speed: st.spd,
        reward: st.reward,
        slowTimer: 0,
        slowFactor: 1,
        healCd: 2.2,
        bobPhase: Math.random() * Math.PI * 2,
      });
    }
  }

  // Move enemies + healer aura
  for (let i = sim.enemies.length - 1; i >= 0; i--) {
    const e = sim.enemies[i];
    e.bobPhase += dt * (e.kind === "runner" ? 14 : 9);
    if (e.slowTimer > 0) {
      e.slowTimer = Math.max(0, e.slowTimer - dt);
      if (e.slowTimer === 0) e.slowFactor = 1;
    }
    if (e.kind === "healer") {
      e.healCd -= dt;
      if (e.healCd <= 0) {
        e.healCd = 2.6;
        for (const ally of sim.enemies) {
          if (Math.hypot(ally.x - e.x, ally.y - e.y) < 0.18) {
            ally.hp = Math.min(ally.maxHp, ally.hp + Math.round(ally.maxHp * 0.14));
          }
        }
        sim.beams.push({ x1: e.x, y1: e.y, x2: e.x, y2: e.y, color: "#30d158", life: 0.25, splash: 0.16 });
      }
    }

    const target = TD_PATH[e.seg];
    if (!target) {
      sim.lives = Math.max(0, sim.lives - (e.kind === "boss" ? 6 : 1));
      sim.enemies.splice(i, 1);
      playGameSound("error");
      if (sim.lives <= 0) {
        sim.winner = "ai";
        return;
      }
      continue;
    }
    const dx = target.x - e.x;
    const dy = target.y - e.y;
    const dist = Math.hypot(dx, dy);
    const step = e.speed * e.slowFactor * dt;
    if (dist <= step) {
      e.x = target.x;
      e.y = target.y;
      e.seg += 1;
    } else {
      e.x += (dx / dist) * step;
      e.y += (dy / dist) * step;
    }
  }

  // Towers rotate, aim, and fire
  for (const t of sim.towers) {
    t.cooldown = Math.max(0, t.cooldown - dt);
    t.recoil = Math.max(0, t.recoil - dt * 6);
    const plot = TD_PLOTS[t.plotId];
    const spec = TOWER_SPECS[t.kind];
    const range = spec.range * (1 + (t.level - 1) * 0.14);
    const dmg = spec.damage * (1 + (t.level - 1) * 0.55);

    let best: TdEnemy | null = null;
    for (const e of sim.enemies) {
      if (Math.hypot(e.x - plot.x, e.y - plot.y) > range) continue;
      if (!best || e.seg > best.seg) best = e;
    }
    if (!best) continue;

    t.angle = Math.atan2(best.y - plot.y, best.x - plot.x);
    if (t.cooldown > 0) continue;

    t.cooldown = 1 / (spec.fireRate * (1 + (t.level - 1) * 0.15));
    t.recoil = 1;
    sim.beams.push({
      x1: plot.x,
      y1: plot.y,
      x2: best.x,
      y2: best.y,
      color: spec.color,
      life: 0.14,
      splash: spec.splash > 0 ? spec.splash : undefined,
    });

    const hitTargets =
      spec.splash > 0
        ? sim.enemies.filter((e) => Math.hypot(e.x - best!.x, e.y - best!.y) <= spec.splash)
        : [best];

    for (const enemy of hitTargets) {
      enemy.hp -= dmg;
      if (spec.slow < 1) {
        enemy.slowFactor = Math.min(enemy.slowFactor, spec.slow);
        enemy.slowTimer = 2.5;
      }
    }
  }

  // Dead enemies award shared gold + floating popups
  for (let i = sim.enemies.length - 1; i >= 0; i--) {
    if (sim.enemies[i].hp <= 0) {
      const dead = sim.enemies[i];
      sim.gold += dead.reward;
      sim.kills += 1;
      sim.pops.push({ x: dead.x, y: dead.y - 0.02, text: `+${dead.reward}g`, color: "#ffd60a", life: 0.75 });
      playGameSound(dead.kind === "boss" ? "explode" : "hit");
      sim.enemies.splice(i, 1);
    }
  }

  if (sim.waveActive && sim.spawnQueue.length === 0 && sim.enemies.length === 0) {
    sim.waveActive = false;
    const bonus = 35 + sim.wave * 8;
    sim.gold += bonus;
    playGameSound("combo");
    if (sim.wave >= TD_MAX_WAVES) {
      sim.winner = "team";
    } else {
      sim.nextWaveIn = 7.5; // Automatic 7.5s prep window before next wave!
    }
  }
}

export function toTdSnapshot(sim: TdSim): TdSnap {
  return {
    matchId: sim.matchId,
    gold: sim.gold,
    lives: sim.lives,
    wave: sim.wave,
    wa: sim.waveActive,
    nwi: sim.nextWaveIn,
    towers: sim.towers.map((t) => ({ pid: t.plotId, k: t.kind, lv: t.level, a: t.angle, rec: t.recoil })),
    enemies: sim.enemies.map((e) => ({
      x: e.x,
      y: e.y,
      k: e.kind,
      hp: e.hp,
      mhp: e.maxHp,
      sl: e.slowTimer > 0,
      bob: Math.sin(e.bobPhase),
    })),
    beams: sim.beams.map((b) => ({ x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2, c: b.color, sp: b.splash })),
    pops: sim.pops.map((p) => ({ x: p.x, y: p.y, t: p.text, c: p.color, l: p.life })),
    kills: sim.kills,
    w: sim.winner,
  };
}

/** Pixel-art inspired 2.5D top-down terrain, stone battlements, rotating turrets & enemy sprites. */
export function renderTdCanvas(
  ctx: CanvasRenderingContext2D,
  snap: TdSnap,
  size: { w: number; h: number },
  selectedPlot: number | null,
) {
  const { w, h } = size;
  const sx = w / TD_W;
  const sy = h / TD_H;
  const s = Math.min(sx, sy);

  ctx.clearRect(0, 0, w, h);

  // Embedded dark mossy pixel-grid field
  ctx.fillStyle = "rgba(18, 22, 26, 0.72)";
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 6);
  ctx.fill();

  // Subtle pixel-art stone & grass micro-tiles for depth
  const tile = 24;
  for (let y = 0; y < h; y += tile) {
    for (let x = 0; x < w; x += tile) {
      const hash = ((x * 37 + y * 17) ^ (x >> 2)) & 15;
      if (hash === 0) {
        ctx.fillStyle = "rgba(48, 209, 88, 0.055)";
        ctx.fillRect(x + 4, y + 4, 6, 4);
        ctx.fillRect(x + 8, y + 8, 4, 4);
      } else if (hash === 1) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.025)";
        ctx.fillRect(x + 6, y + 10, 8, 6);
      }
    }
  }

  // 2.5D Recessed Cobblestone Road (shadow edge + dark curb + stone track + pixel pavers)
  const tracePath = () => {
    ctx.beginPath();
    TD_PATH.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x * sx, pt.y * sy) : ctx.lineTo(pt.x * sx, pt.y * sy)));
  };

  ctx.save();
  ctx.lineCap = "square";
  ctx.lineJoin = "miter";
  tracePath();
  ctx.strokeStyle = "#0b0e13";
  ctx.lineWidth = 0.098 * s;
  ctx.stroke();

  tracePath();
  ctx.strokeStyle = "#222933";
  ctx.lineWidth = 0.084 * s;
  ctx.stroke();

  tracePath();
  ctx.strokeStyle = "rgba(255,255,255,0.06)";
  ctx.lineWidth = 0.048 * s;
  ctx.setLineDash([6, 10]);
  ctx.stroke();
  ctx.restore();

  // Entry Rift Portal (pixel-stepped diamond aura)
  const start = TD_PATH[0];
  ctx.fillStyle = "rgba(255, 69, 58, 0.2)";
  ctx.fillRect(start.x * sx - 16, start.y * sy - 16, 32, 32);
  ctx.strokeStyle = "#ff453a";
  ctx.lineWidth = 2;
  ctx.strokeRect(start.x * sx - 14, start.y * sy - 14, 28, 28);
  ctx.fillStyle = "#ff453a";
  ctx.fillRect(start.x * sx - 6, start.y * sy - 6, 12, 12);

  // 2.5D Pixel Fortress Keep at Goal
  const end = TD_PATH[TD_PATH.length - 1];
  const gx = end.x * sx;
  const gy = end.y * sy;
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillRect(gx - 18, gy - 12, 36, 34);
  ctx.fillStyle = "#26303d";
  ctx.fillRect(gx - 18, gy - 18, 36, 32);
  ctx.fillStyle = "#364354";
  // Pixel battlements
  for (const ox of [-18, -6, 6]) {
    ctx.fillRect(gx + ox, gy - 22, 10, 6);
  }
  ctx.fillStyle = "#30d158";
  ctx.fillRect(gx - 6, gy - 6, 12, 12);

  // Build Plots & Pixel-Art Rotating Towers
  const towerByPlot = new Map(snap.towers.map((t) => [t.pid, t]));

  for (const plot of TD_PLOTS) {
    const px = plot.x * sx;
    const py = plot.y * sy;
    const tower = towerByPlot.get(plot.id);
    const isSel = selectedPlot === plot.id;

    if (isSel && tower) {
      const spec = TOWER_SPECS[tower.k];
      const range = spec.range * (1 + (tower.lv - 1) * 0.14) * s;
      ctx.fillStyle = `${spec.color}14`;
      ctx.strokeStyle = `${spec.color}66`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(px, py, range, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    if (!tower) {
      // Recessed pixel-beveled stone foundation pad
      ctx.fillStyle = isSel ? "rgba(10, 132, 255, 0.22)" : "rgba(255,255,255,0.035)";
      ctx.strokeStyle = isSel ? "#0a84ff" : "rgba(255,255,255,0.14)";
      ctx.lineWidth = isSel ? 2 : 1.2;
      ctx.fillRect(px - 15, py - 15, 30, 30);
      ctx.strokeRect(px - 15, py - 15, 30, 30);
      ctx.fillStyle = isSel ? "#64d2ff" : "rgba(255,255,255,0.28)";
      ctx.font = "700 14px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("+", px, py + 0.5);
    } else {
      const spec = TOWER_SPECS[tower.k];
      // 2.5D Pedestal drop shadow + raised stone plinth
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.fillRect(px - 15, py - 11, 32, 30);
      ctx.fillStyle = "#1c222c";
      ctx.fillRect(px - 16, py - 16, 32, 30);
      ctx.fillStyle = "#2b3342";
      ctx.fillRect(px - 16, py - 18, 32, 24);
      ctx.strokeStyle = isSel ? "#ffffff" : spec.color;
      ctx.lineWidth = isSel ? 2 : 1.4;
      ctx.strokeRect(px - 16, py - 18, 32, 24);

      // Rotating Turret Sprite per tower kind
      ctx.save();
      ctx.translate(px, py - 5);
      ctx.rotate(tower.a);
      const kick = tower.rec * 3.5;
      if (tower.k === "laser") {
        ctx.fillStyle = spec.color;
        ctx.fillRect(0 - kick, -5, 14, 3);
        ctx.fillRect(0 - kick, 2, 14, 3);
        ctx.fillStyle = "#e6e8eb";
        ctx.fillRect(-6, -6, 12, 12);
      } else if (tower.k === "cannon") {
        ctx.fillStyle = "#3f2e1f";
        ctx.fillRect(-7, -7, 14, 14);
        ctx.fillStyle = spec.color;
        ctx.fillRect(0 - kick, -4.5, 16, 9);
      } else if (tower.k === "frost") {
        ctx.fillStyle = spec.color;
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(0, -8);
        ctx.lineTo(-8, 0);
        ctx.lineTo(0, 8);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(-2.5, -2.5, 5, 5);
      } else {
        ctx.fillStyle = "#251c33";
        ctx.fillRect(-6, -6, 12, 12);
        ctx.fillStyle = spec.color;
        ctx.fillRect(2 - kick, -2, 19, 4);
      }
      ctx.restore();

      // Pixel level pips along pedestal edge
      for (let lv = 0; lv < tower.lv; lv++) {
        ctx.fillStyle = "#ffd60a";
        ctx.fillRect(px - (tower.lv - 1) * 4 + lv * 8 - 2, py + 9, 4, 4);
      }
    }
  }

  // Projectiles / Beams
  for (const b of snap.beams) {
    if (b.x1 !== b.x2 || b.y1 !== b.y2) {
      ctx.strokeStyle = b.c;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(b.x1 * sx, b.y1 * sy - 5);
      ctx.lineTo(b.x2 * sx, b.y2 * sy);
      ctx.stroke();
    }
    if (b.sp) {
      ctx.fillStyle = `${b.c}24`;
      ctx.strokeStyle = `${b.c}66`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(b.x2 * sx, b.y2 * sy, b.sp * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Pixel-Art Styled Enemies with Walk Bobbing & Distinct Silhouettes
  for (const e of snap.enemies) {
    const ex = e.x * sx;
    const ey = e.y * sy + e.bob * 2;
    const r = e.k === "boss" ? 15 : e.k === "armored" ? 11 : e.k === "healer" ? 10 : e.k === "runner" ? 7.5 : 9;

    // Ground shadow
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(ex - r * 0.9, e.y * sy + r * 0.45, r * 1.8, 5);

    const bodyCol = e.sl
      ? "#64d2ff"
      : e.k === "boss"
        ? "#bf5af2"
        : e.k === "armored"
          ? "#ff9f0a"
          : e.k === "healer"
            ? "#30d158"
            : e.k === "runner"
              ? "#ffd60a"
              : "#ff453a";

    // Crisp pixel-block character sprite
    ctx.fillStyle = bodyCol;
    ctx.fillRect(ex - r, ey - r, r * 2, r * 1.8);
    // Helmet / crown / horns detail
    ctx.fillStyle = "#12151c";
    ctx.fillRect(ex - r * 0.75, ey - r * 0.35, r * 1.5, r * 0.55);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(ex - r * 0.45, ey - r * 0.2, 2.5, 2.5);
    ctx.fillRect(ex + r * 0.2, ey - r * 0.2, 2.5, 2.5);

    if (e.k === "boss" || e.k === "armored") {
      // Shoulder pauldrons / horns
      ctx.fillStyle = "#e6e8eb";
      ctx.fillRect(ex - r - 2, ey - r - 3, 4, 5);
      ctx.fillRect(ex + r - 2, ey - r - 3, 4, 5);
    }

    // Crisp HP bar
    const bw = r * 2.4;
    ctx.fillStyle = "rgba(0,0,0,0.7)";
    ctx.fillRect(ex - bw / 2, ey - r - 8, bw, 4);
    ctx.fillStyle = "#30d158";
    ctx.fillRect(ex - bw / 2, ey - r - 8, bw * Math.max(0, e.hp / Math.max(1, e.mhp)), 4);
  }

  // Floating Gold Popups
  for (const pop of snap.pops) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, pop.l * 1.4));
    ctx.fillStyle = pop.c;
    ctx.font = "700 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(pop.t, pop.x * sx, pop.y * sy);
    ctx.restore();
  }
}

export function getTdResult(snap: TdSnap): MatchResult | null {
  if (!snap.w) return null;
  const won = snap.w === "team";
  return {
    matchId: snap.matchId,
    outcome: won ? "team" : "ai",
    title: won ? "Kale Korundu!" : "Kale Düştü!",
    subtitle: won
      ? `${TD_MAX_WAVES} dalganın tamamı temizlendi (${snap.kills} imha)`
      : `Dalga ${snap.wave}/${TD_MAX_WAVES} · ${snap.kills} düşman imha edildi`,
  };
}
