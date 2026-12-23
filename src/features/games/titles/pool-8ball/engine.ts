import type { GameDifficulty, MatchResult } from "../../contracts";
import { playGameSound } from "../../sound";
import type { PointerInput, RealtimeSimConfig } from "../../use-realtime-canvas";

const W = 1.8;
const H = 1.0;
const RAIL = 0.068;
const BALL_R = 0.025;
const POCKET_R = 0.048;

const POCKETS = [
  { x: RAIL, y: RAIL },
  { x: W / 2, y: RAIL - 0.006 },
  { x: W - RAIL, y: RAIL },
  { x: RAIL, y: H - RAIL },
  { x: W / 2, y: H - RAIL + 0.006 },
  { x: W - RAIL, y: H - RAIL },
];

export const BALL_COLORS: Record<number, string> = {
  0: "#f8fafc",
  1: "#facc15",
  2: "#0a84ff",
  3: "#ef4444",
  4: "#a855f7",
  5: "#f97316",
  6: "#22c55e",
  7: "#991b1b",
  8: "#111827",
  9: "#facc15",
  10: "#0a84ff",
  11: "#ef4444",
  12: "#a855f7",
  13: "#f97316",
  14: "#22c55e",
  15: "#991b1b",
};

export type PoolBall = {
  id: number; // 0 = cue, 1..7 = solid, 8 = 8-ball, 9..15 = stripe
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 3D unit vector of the ball's number-disc pole for authentic 3D sphere rolling! */
  nx: number;
  ny: number;
  nz: number;
  potted: boolean;
  /** True while smoothly spiraling & shrinking down into a pocket hole. */
  falling: boolean;
  fallT: number; // 0..1
  fallPx: number;
  fallPy: number;
};

export type BallGroup = "solid" | "stripe" | null;

export type PoolSim = {
  matchId: string;
  balls: PoolBall[];
  turn: "host" | "guest";
  hostGroup: BallGroup;
  guestGroup: BallGroup;
  phase: "aim" | "moving" | "over";
  dragging: boolean;
  aimX: number;
  aimY: number;
  power: number; // 0..1
  aiThink: number;
  pottedThisShot: number[];
  scratchedThisShot: boolean;
  message: string;
  winner: "host" | "guest" | null;
};

export type PoolSnap = {
  matchId: string;
  balls: { id: number; x: number; y: number; nx: number; ny: number; nz: number; p: boolean; f: boolean; ft: number }[];
  turn: "host" | "guest";
  hg: BallGroup;
  gg: BallGroup;
  phase: "aim" | "moving" | "over";
  drag: boolean;
  ax: number;
  ay: number;
  pw: number;
  msg: string;
  w: "host" | "guest" | null;
};

export type PoolHud = {
  turn: "host" | "guest";
  hostGroup: BallGroup;
  guestGroup: BallGroup;
  solidsLeft: number;
  stripesLeft: number;
  message: string;
  phase: "aim" | "moving" | "over";
};

/** Exact Rodrigues 3D rotation of a ball's surface pole `(nx, ny, nz)` as it rolls by `(dx, dy)`. */
function rollBallOrientation(b: PoolBall, dx: number, dy: number) {
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) return;
  const theta = dist / BALL_R;
  // Rolling axis in XY plane perpendicular to travel direction: k = (-dy/dist, dx/dist, 0)
  const kx = -dy / dist;
  const ky = dx / dist;
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const dot = kx * b.nx + ky * b.ny;

  // Rodrigues: v' = v*cosT + (k x v)*sinT + k*(k.v)*(1 - cosT)
  const cx = ky * b.nz;
  const cy = -kx * b.nz;
  const cz = kx * b.ny - ky * b.nx;

  const nnx = b.nx * cosT + cx * sinT + kx * dot * (1 - cosT);
  const nny = b.ny * cosT + cy * sinT + ky * dot * (1 - cosT);
  const nnz = b.nz * cosT + cz * sinT;
  const len = Math.hypot(nnx, nny, nnz) || 1;
  b.nx = nnx / len;
  b.ny = nny / len;
  b.nz = nnz / len;
}

function makeBall(id: number, x: number, y: number): PoolBall {
  // Slight natural initial tilt on numbered balls so the rack looks lifelike
  const tilt = id === 0 ? 0.25 : 0.35;
  const ang = (id * 2.1) % (Math.PI * 2);
  const nx = Math.cos(ang) * tilt;
  const ny = Math.sin(ang) * tilt;
  const nz = Math.sqrt(Math.max(0.1, 1 - nx * nx - ny * ny));
  return { id, x, y, vx: 0, vy: 0, nx, ny, nz, potted: false, falling: false, fallT: 0, fallPx: 0, fallPy: 0 };
}

function createRack(): PoolBall[] {
  const balls: PoolBall[] = [makeBall(0, W * 0.27, H * 0.5)];
  const order = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15];
  const startX = W * 0.69;
  const startY = H * 0.5;
  const dx = BALL_R * 1.76;
  const dy = BALL_R * 2.04;
  let k = 0;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col <= row; col++) {
      const x = startX + row * dx;
      const y = startY + (col - row / 2) * dy;
      balls.push(makeBall(order[k++], x, y));
    }
  }
  return balls;
}

const isSolid = (id: number) => id >= 1 && id <= 7;
const isStripe = (id: number) => id >= 9 && id <= 15;

function remainingForGroup(balls: PoolBall[], group: BallGroup): number {
  if (!group) return 7;
  return balls.filter((b) => !b.potted && (group === "solid" ? isSolid(b.id) : isStripe(b.id))).length;
}

function respawnCueBall(balls: PoolBall[]) {
  const cue = balls[0];
  cue.potted = false;
  cue.falling = false;
  cue.fallT = 0;
  cue.vx = 0;
  cue.vy = 0;
  let x = W * 0.27;
  const y = H * 0.5;
  for (let tries = 0; tries < 20; tries++) {
    const overlap = balls.some((b) => b.id !== 0 && !b.potted && Math.hypot(b.x - x, b.y - y) < BALL_R * 2.3);
    if (!overlap) break;
    x -= 0.04;
    if (x < RAIL + BALL_R * 2) x = W * 0.35;
  }
  cue.x = x;
  cue.y = y;
}

function isPathClear(
  balls: PoolBall[],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  ignoreIds: Set<number>,
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return true;
  const clearance = BALL_R * 2.05;
  for (const b of balls) {
    if (b.potted || ignoreIds.has(b.id)) continue;
    const t = Math.max(0, Math.min(1, ((b.x - x1) * dx + (b.y - y1) * dy) / lenSq));
    const px = x1 + dx * t;
    const py = y1 + dy * t;
    if (Math.hypot(b.x - px, b.y - py) < clearance) return false;
  }
  return true;
}

function chooseAiShot(sim: PoolSim, difficulty: GameDifficulty): { vx: number; vy: number } {
  const cue = sim.balls[0];
  const group = sim.guestGroup;
  const left = remainingForGroup(sim.balls, group);
  const targets = sim.balls.filter((b) => {
    if (b.potted || b.id === 0) return false;
    if (group === null) return b.id !== 8;
    if (left === 0) return b.id === 8;
    return group === "solid" ? isSolid(b.id) : isStripe(b.id);
  });

  let bestScore = -Infinity;
  let bestAngle: number | null = null;
  let bestSpeed = 1.45;

  for (const t of targets) {
    for (const p of POCKETS) {
      const toPocketX = p.x - t.x;
      const toPocketY = p.y - t.y;
      const distP = Math.hypot(toPocketX, toPocketY);
      if (distP < 0.01) continue;
      // Ghost ball impact point behind target ball
      const gx = t.x - (toPocketX / distP) * (BALL_R * 2);
      const gy = t.y - (toPocketY / distP) * (BALL_R * 2);
      if (gx < RAIL + BALL_R || gx > W - RAIL - BALL_R || gy < RAIL + BALL_R || gy > H - RAIL - BALL_R) continue;
      const toGhostX = gx - cue.x;
      const toGhostY = gy - cue.y;
      const distG = Math.hypot(toGhostX, toGhostY);
      if (distG < 0.01) continue;

      const dot = (toGhostX * toPocketX + toGhostY * toPocketY) / (distG * distP);
      if (dot < 0.28) continue;

      const ignore = new Set<number>([0, t.id]);
      const cueClear = isPathClear(sim.balls, cue.x, cue.y, gx, gy, ignore);
      const pocketClear = isPathClear(sim.balls, t.x, t.y, p.x, p.y, ignore);
      if (!cueClear || !pocketClear) continue;

      // Prefer straight cuts, short pocket runs, and clear cue travel
      const score = dot * 2.4 - distP * 0.7 - distG * 0.4;
      if (score > bestScore) {
        bestScore = score;
        bestAngle = Math.atan2(toGhostY, toGhostX);
        // Compensate power for cut angle so thin cuts still reach the pocket
        const cutBoost = 1 / Math.max(0.42, dot);
        bestSpeed = Math.min(2.35, (0.95 + (distG + distP) * 0.68) * Math.min(1.5, cutBoost));
      }
    }
  }

  // Tactical safety / cluster hit fallback if all direct pots are obstructed
  if (bestAngle === null && targets.length > 0) {
    const nearest = [...targets].sort(
      (a, b) => Math.hypot(a.x - cue.x, a.y - cue.y) - Math.hypot(b.x - cue.x, b.y - cue.y),
    )[0];
    bestAngle = Math.atan2(nearest.y - cue.y, nearest.x - cue.x);
    bestSpeed = 1.25;
  }

  const jitter = difficulty === "hard" ? 0.008 : difficulty === "medium" ? 0.032 : 0.085;
  const ang = (bestAngle ?? 0) + (Math.random() - 0.5) * jitter;
  return { vx: Math.cos(ang) * bestSpeed, vy: Math.sin(ang) * bestSpeed };
}

export const pool8BallConfig: RealtimeSimConfig<PoolSim, PoolSnap, PoolHud> = {
  gameId: "pool-8ball",
  aspect: W / H,

  createSim: ({ matchSeq }) => ({
    matchId: `pool-${matchSeq}-${Date.now()}`,
    balls: createRack(),
    turn: "host",
    hostGroup: null,
    guestGroup: null,
    phase: "aim",
    dragging: false,
    aimX: W * 0.27,
    aimY: H * 0.5,
    power: 0,
    aiThink: 0.9,
    pottedThisShot: [],
    scratchedThisShot: false,
    message: "Beyaz topu geriye çekip bırakarak vuruş yap.",
    winner: null,
  }),

  step: (sim, dt, inputs: { host: PointerInput; guest: PointerInput }, opts) => {
    if (sim.phase === "over") return;

    const cue = sim.balls[0];

    if (sim.phase === "aim") {
      // AI turn when solo
      if (!opts.connected && sim.turn === "guest") {
        sim.aiThink -= dt;
        if (sim.aiThink <= 0) {
          const shot = chooseAiShot(sim, opts.difficulty);
          cue.vx = shot.vx;
          cue.vy = shot.vy;
          sim.phase = "moving";
          sim.pottedThisShot = [];
          sim.scratchedThisShot = false;
          sim.aiThink = 0.9;
          playGameSound("poolCue");
        }
        return;
      }

      const activeInput = sim.turn === "host" ? inputs.host : inputs.guest;
      const px = activeInput.x * W;
      const py = activeInput.y * H;

      if (activeInput.down) {
        sim.dragging = true;
        sim.aimX = px;
        sim.aimY = py;
        const pull = Math.hypot(cue.x - px, cue.y - py);
        sim.power = Math.min(1, Math.max(0.06, pull / 0.44));
      } else if (sim.dragging) {
        sim.dragging = false;
        const dx = cue.x - sim.aimX;
        const dy = cue.y - sim.aimY;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.022) {
          const spd = 0.6 + sim.power * 2.25;
          cue.vx = (dx / dist) * spd;
          cue.vy = (dy / dist) * spd;
          sim.phase = "moving";
          sim.pottedThisShot = [];
          sim.scratchedThisShot = false;
          playGameSound("poolCue");
        }
        sim.power = 0;
      } else {
        sim.aimX = px;
        sim.aimY = py;
      }
      return;
    }

    // Advance balls currently spiraling down into pockets (realistic gravity drop!)
    for (const b of sim.balls) {
      if (!b.falling) continue;
      b.fallT = Math.min(1, b.fallT + dt / 0.28);
      const pull = Math.min(1, dt * 13);
      const prevX = b.x;
      const prevY = b.y;
      b.x += (b.fallPx - b.x) * pull + b.vx * dt * 0.25;
      b.y += (b.fallPy - b.y) * pull + b.vy * dt * 0.25;
      b.vx *= Math.pow(0.84, dt * 60);
      b.vy *= Math.pow(0.84, dt * 60);
      rollBallOrientation(b, b.x - prevX, b.y - prevY);
      if (b.fallT >= 1) {
        b.falling = false;
        b.potted = true;
        b.vx = 0;
        b.vy = 0;
      }
    }

    // Physics sub-steps (6 per frame for ultra-crisp billiard collisions & authentic rolling)
    const subDt = dt / 6;
    let playedBallHit = false;
    let playedRailHit = false;
    for (let s = 0; s < 6; s++) {
      for (const b of sim.balls) {
        if (b.potted || b.falling) continue;
        const stepDx = b.vx * subDt;
        const stepDy = b.vy * subDt;
        b.x += stepDx;
        b.y += stepDy;
        rollBallOrientation(b, stepDx, stepDy);

        // Realistic baize rolling deceleration (smooth glide to a gentle stop)
        const spd = Math.hypot(b.vx, b.vy);
        if (spd > 0) {
          const decel = (0.34 + spd * 0.38) * subDt;
          const nextSpd = Math.max(0, spd - decel);
          if (nextSpd < 0.008) {
            b.vx = 0;
            b.vy = 0;
          } else {
            const scale = nextSpd / spd;
            b.vx *= scale;
            b.vy *= scale;
          }
        }

        // Check pocket rim gravity capture & drop!
        let fell = false;
        for (const p of POCKETS) {
          const pd = Math.hypot(b.x - p.x, b.y - p.y);
          // Slight rim slope pull when barely overhanging the pocket lip
          if (pd < POCKET_R * 1.28 && pd >= POCKET_R * 0.98) {
            const nx = (p.x - b.x) / (pd || 1);
            const ny = (p.y - b.y) / (pd || 1);
            b.vx += nx * 1.15 * subDt;
            b.vy += ny * 1.15 * subDt;
          }
          if (pd < POCKET_R * 0.98) {
            b.falling = true;
            b.fallT = 0;
            b.fallPx = p.x;
            b.fallPy = p.y;
            fell = true;
            if (b.id === 0) {
              sim.scratchedThisShot = true;
            } else {
              sim.pottedThisShot.push(b.id);
            }
            playGameSound("poolPocket");
            break;
          }
        }
        if (fell) continue;

        // Cushion bounces (skip wall right inside pocket mouths so corner shots drop smoothly)
        const nearPocketMouth = POCKETS.some((p) => Math.hypot(b.x - p.x, b.y - p.y) < POCKET_R * 1.38);
        if (!nearPocketMouth) {
          if (b.x < RAIL + BALL_R) {
            b.x = RAIL + BALL_R;
            b.vx = Math.abs(b.vx) * 0.84;
            if (!playedRailHit) {
              playGameSound("poolRail");
              playedRailHit = true;
            }
          } else if (b.x > W - RAIL - BALL_R) {
            b.x = W - RAIL - BALL_R;
            b.vx = -Math.abs(b.vx) * 0.84;
            if (!playedRailHit) {
              playGameSound("poolRail");
              playedRailHit = true;
            }
          }
          if (b.y < RAIL + BALL_R) {
            b.y = RAIL + BALL_R;
            b.vy = Math.abs(b.vy) * 0.84;
            if (!playedRailHit) {
              playGameSound("poolRail");
              playedRailHit = true;
            }
          } else if (b.y > H - RAIL - BALL_R) {
            b.y = H - RAIL - BALL_R;
            b.vy = -Math.abs(b.vy) * 0.84;
            if (!playedRailHit) {
              playGameSound("poolRail");
              playedRailHit = true;
            }
          }
        }
      }

      // Elastic ball-ball collisions
      for (let i = 0; i < sim.balls.length; i++) {
        const a = sim.balls[i];
        if (a.potted || a.falling) continue;
        for (let j = i + 1; j < sim.balls.length; j++) {
          const b = sim.balls[j];
          if (b.potted || b.falling) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          const minD = BALL_R * 2;
          if (dist > 0 && dist < minD) {
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = (minD - dist) / 2;
            a.x -= nx * overlap;
            a.y -= ny * overlap;
            b.x += nx * overlap;
            b.y += ny * overlap;

            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const sep = rvx * nx + rvy * ny;
            if (sep < 0) {
              const imp = -sep * 0.97;
              a.vx -= imp * nx;
              a.vy -= imp * ny;
              b.vx += imp * nx;
              b.vy += imp * ny;
              if (!playedBallHit && -sep > 0.06) {
                playGameSound("poolHit");
                playedBallHit = true;
              }
            }
          }
        }
      }
    }

    // Wait until all balls stop rolling AND finish falling into pockets
    const stillMoving = sim.balls.some((b) => b.falling || (!b.potted && (b.vx !== 0 || b.vy !== 0)));
    if (stillMoving) return;

    // Evaluate shot outcome
    const shooter = sim.turn;
    const other: "host" | "guest" = shooter === "host" ? "guest" : "host";
    const shooterGroup = shooter === "host" ? sim.hostGroup : sim.guestGroup;
    const potted8 = sim.pottedThisShot.includes(8);

    if (potted8) {
      const hadCleared = shooterGroup !== null && remainingForGroup(sim.balls, shooterGroup) === 0;
      sim.phase = "over";
      sim.winner = hadCleared && !sim.scratchedThisShot ? shooter : other;
      sim.message = sim.winner === shooter ? "8-Top temizce girdi!" : "Erken 8-Top veya faul!";
      return;
    }

    if (sim.scratchedThisShot) {
      respawnCueBall(sim.balls);
      sim.turn = other;
      sim.phase = "aim";
      sim.message = "Faul! Beyaz top deliğe girdi — sıra rakibe geçti.";
      return;
    }

    // Assign solid/stripe groups on first non-8 pot
    const firstNon8 = sim.pottedThisShot.find((id) => id !== 8);
    if (firstNon8 !== undefined && sim.hostGroup === null) {
      const grp: BallGroup = isSolid(firstNon8) ? "solid" : "stripe";
      const oppGrp: BallGroup = grp === "solid" ? "stripe" : "solid";
      if (shooter === "host") {
        sim.hostGroup = grp;
        sim.guestGroup = oppGrp;
      } else {
        sim.guestGroup = grp;
        sim.hostGroup = oppGrp;
      }
    }

    const updatedGroup = shooter === "host" ? sim.hostGroup : sim.guestGroup;
    const scoredOwn = sim.pottedThisShot.some((id) =>
      updatedGroup === "solid" ? isSolid(id) : updatedGroup === "stripe" ? isStripe(id) : id !== 8,
    );

    if (scoredOwn) {
      sim.phase = "aim";
      sim.message = "Güzel vuruş! Tekrar atış hakkı.";
    } else {
      sim.turn = other;
      sim.phase = "aim";
      sim.message = "Sıra değişti.";
    }
  },

  toSnapshot: (sim) => ({
    matchId: sim.matchId,
    balls: sim.balls.map((b) => ({
      id: b.id,
      x: b.x,
      y: b.y,
      nx: b.nx,
      ny: b.ny,
      nz: b.nz,
      p: b.potted,
      f: b.falling,
      ft: b.fallT,
    })),
    turn: sim.turn,
    hg: sim.hostGroup,
    gg: sim.guestGroup,
    phase: sim.phase,
    drag: sim.dragging,
    ax: sim.aimX,
    ay: sim.aimY,
    pw: sim.power,
    msg: sim.message,
    w: sim.winner,
  }),

  render: (ctx, snap, { w, h }) => {
    const sx = w / W;
    const sy = h / H;
    const s = Math.min(sx, sy);

    // Outer 3D beveled dark walnut-slate frame
    const railGrad = ctx.createLinearGradient(0, 0, 0, h);
    railGrad.addColorStop(0, "#2b2420");
    railGrad.addColorStop(0.5, "#1c1816");
    railGrad.addColorStop(1, "#120f0e");
    ctx.fillStyle = railGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle brass diamond rail sights
    ctx.fillStyle = "rgba(214, 165, 110, 0.45)";
    for (const fx of [0.25, 0.375, 0.625, 0.75]) {
      ctx.beginPath();
      ctx.arc(w * fx, RAIL * sy * 0.45, 2.5, 0, Math.PI * 2);
      ctx.arc(w * fx, h - RAIL * sy * 0.45, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Inner baize felt with 3D overhead spotlight & recessed cushion shadow
    const rx = RAIL * sx;
    const ry = RAIL * sy;
    const fw = (W - RAIL * 2) * sx;
    const fh = (H - RAIL * 2) * sy;

    const felt = ctx.createRadialGradient(w * 0.5, h * 0.46, 15, w * 0.5, h * 0.5, w * 0.62);
    felt.addColorStop(0, "#16523f");
    felt.addColorStop(0.65, "#0e382b");
    felt.addColorStop(1, "#08221a");
    ctx.fillStyle = felt;
    ctx.beginPath();
    ctx.roundRect(rx, ry, fw, fh, 8);
    ctx.fill();

    // Inner cushion 3D drop shadow along rails
    ctx.save();
    ctx.strokeStyle = "rgba(0,0,0,0.48)";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.roundRect(rx + 2, ry + 2, fw - 4, fh - 4, 7);
    ctx.stroke();
    ctx.restore();

    // Subtle break line & spot
    ctx.strokeStyle = "rgba(255,255,255,0.09)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(W * 0.27 * sx, ry + 6);
    ctx.lineTo(W * 0.27 * sx, ry + fh - 6);
    ctx.stroke();

    // 3D Recessed Pockets
    for (const p of POCKETS) {
      const px = p.x * sx;
      const py = p.y * sy;
      const pr = POCKET_R * s;
      ctx.fillStyle = "#040608";
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(214, 165, 110, 0.25)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Aim guide + ghost-ball collision preview & tapered cue stick
    const cue = snap.balls[0];
    if (snap.phase === "aim" && cue && !cue.p && snap.drag) {
      const dx = cue.x - snap.ax;
      const dy = cue.y - snap.ay;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.015) {
        const nx = dx / dist;
        const ny = dy / dist;

        // Raycast first hit ball along aim vector for ghost-ball preview
        let hitDist = 0.72;
        let hitBall: { x: number; y: number } | null = null;
        for (const b of snap.balls) {
          if (b.id === 0 || b.p) continue;
          const bx = b.x - cue.x;
          const by = b.y - cue.y;
          const proj = bx * nx + by * ny;
          if (proj <= 0) continue;
          const perpSq = bx * bx + by * by - proj * proj;
          const hitR = BALL_R * 2;
          if (perpSq < hitR * hitR) {
            const dHit = proj - Math.sqrt(hitR * hitR - perpSq);
            if (dHit > 0 && dHit < hitDist) {
              hitDist = dHit;
              hitBall = b;
            }
          }
        }

        const gx = cue.x + nx * hitDist;
        const gy = cue.y + ny * hitDist;

        ctx.save();
        ctx.setLineDash([4, 5]);
        ctx.strokeStyle = "rgba(255,255,255,0.55)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cue.x * sx, cue.y * sy);
        ctx.lineTo(gx * sx, gy * sy);
        ctx.stroke();

        // Ghost ball ring + target ball deflection line
        if (hitBall) {
          ctx.setLineDash([]);
          ctx.strokeStyle = "rgba(255,255,255,0.38)";
          ctx.beginPath();
          ctx.arc(gx * sx, gy * sy, BALL_R * s, 0, Math.PI * 2);
          ctx.stroke();
          const tdx = hitBall.x - gx;
          const tdy = hitBall.y - gy;
          const td = Math.hypot(tdx, tdy) || 1;
          ctx.strokeStyle = "rgba(100, 210, 255, 0.65)";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(hitBall.x * sx, hitBall.y * sy);
          ctx.lineTo((hitBall.x + (tdx / td) * 0.22) * sx, (hitBall.y + (tdy / td) * 0.22) * sy);
          ctx.stroke();
        }
        ctx.restore();

        // Tapered cue stick + power indicator
        const pullback = 0.045 + snap.pw * 0.16;
        const stickLen = 0.44;
        const x1 = (cue.x - nx * pullback) * sx;
        const y1 = (cue.y - ny * pullback) * sy;
        const x2 = (cue.x - nx * (pullback + stickLen)) * sx;
        const y2 = (cue.y - ny * (pullback + stickLen)) * sy;
        ctx.save();
        ctx.shadowColor = "rgba(0,0,0,0.5)";
        ctx.shadowBlur = 8;
        ctx.strokeStyle = "#d8ad78";
        ctx.lineWidth = 5.5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.strokeStyle = "#0a84ff";
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1 - nx * 8, y1 - ny * 8);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Draw 3D-Rolling & Gravity-Dropping Balls
    for (const b of snap.balls) {
      if (b.p) continue;
      const bx = b.x * sx;
      const by = b.y * sy;
      // Smooth shrink & darken into pocket void while falling!
      const dropScale = b.f ? 1 - b.ft * 0.44 : 1;
      const dropAlpha = b.f ? Math.max(0, 1 - Math.pow(b.ft, 1.8)) : 1;
      const r = BALL_R * s * dropScale;

      ctx.save();
      ctx.globalAlpha = dropAlpha;

      // Soft directional table shadow (vanishes as ball drops into the hole)
      if (!b.f) {
        ctx.fillStyle = "rgba(0,0,0,0.44)";
        ctx.beginPath();
        ctx.ellipse(bx + 2.5, by + 3.5, r * 1.02, r * 0.92, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      const color = BALL_COLORS[b.id] ?? "#fff";
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fillStyle = isStripe(b.id) ? "#f1f5f9" : color;
      ctx.fill();

      // Clip all rolling 3D surface markings inside the sphere silhouette
      ctx.save();
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.clip();

      // Rolling 3D Stripe Band (tilts & shifts with the ball's 3D pole orientation!)
      if (isStripe(b.id)) {
        const bandAng = Math.atan2(b.ny, b.nx);
        ctx.save();
        ctx.translate(bx + b.nx * r * 0.45, by + b.ny * r * 0.45);
        ctx.rotate(bandAng);
        ctx.fillStyle = color;
        ctx.fillRect(-r * 1.4, -r * 0.5, r * 2.8, r * 1.0);
        ctx.restore();
      }

      // Rolling 3D Number Disc (or subtle red pro-dot on the white cue ball!)
      if (b.nz > -0.15) {
        const px = bx + b.nx * r * 0.72;
        const py = by + b.ny * r * 0.72;
        const foreshorten = Math.max(0.18, b.nz);
        const tiltAng = Math.atan2(b.ny, b.nx);

        if (b.id === 0) {
          // Classic Aramith red pro-spot on cue ball so spin/roll is visibly tactile
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(tiltAng);
          ctx.fillStyle = "rgba(220, 38, 38, 0.75)";
          ctx.beginPath();
          ctx.ellipse(0, 0, r * 0.16 * foreshorten, r * 0.16, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(tiltAng);
          ctx.scale(foreshorten, 1);
          ctx.fillStyle = "#f8fafc";
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.44, 0, Math.PI * 2);
          ctx.fill();
          if (b.nz > 0.25) {
            ctx.rotate(-tiltAng);
            ctx.fillStyle = "#0f172a";
            ctx.font = `700 ${Math.max(7, Math.round(r * 0.68))}px system-ui, sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(String(b.id), 0, 0.5);
          }
          ctx.restore();
        }
      }

      // 3D spherical lighting gradient + specular shine + pocket fall darkening
      const sphere = ctx.createRadialGradient(bx - r * 0.35, by - r * 0.35, r * 0.08, bx, by, r);
      sphere.addColorStop(0, "rgba(255,255,255,0.36)");
      sphere.addColorStop(0.52, "rgba(255,255,255,0)");
      sphere.addColorStop(1, "rgba(0,0,0,0.4)");
      ctx.fillStyle = sphere;
      ctx.fillRect(bx - r, by - r, r * 2, r * 2);

      if (b.f) {
        ctx.fillStyle = `rgba(0,0,0,${b.ft * 0.75})`;
        ctx.fillRect(bx - r, by - r, r * 2, r * 2);
      }

      ctx.restore();
      ctx.restore();
    }
  },

  getHud: (snap) => ({
    turn: snap.turn,
    hostGroup: snap.hg,
    guestGroup: snap.gg,
    solidsLeft: snap.balls.filter((b) => !b.p && isSolid(b.id)).length,
    stripesLeft: snap.balls.filter((b) => !b.p && isStripe(b.id)).length,
    message: snap.msg,
    phase: snap.phase,
  }),

  getResult: (snap, names): MatchResult | null => {
    if (!snap.w) return null;
    const hostWon = snap.w === "host";
    const winnerName = hostWon ? names.hostName : names.guestName;
    return {
      matchId: snap.matchId,
      outcome: hostWon ? "host" : names.connected ? "guest" : "ai",
      title: `${winnerName} kazandı!`,
      subtitle: snap.msg,
    };
  },
};
