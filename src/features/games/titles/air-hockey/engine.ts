import type { GameDifficulty, MatchResult } from "../../contracts";
import { playGameSound } from "../../sound";
import type { PointerInput, RealtimeSimConfig } from "../../use-realtime-canvas";

export const AIR_HOCKEY_WIN = 7;

export type Spark = { x: number; y: number; vx: number; vy: number; life: number; color: string };

export type AirHockeySim = {
  matchId: string;
  puck: { x: number; y: number; vx: number; vy: number };
  trail: { x: number; y: number }[];
  host: { x: number; y: number; vx: number; vy: number };
  guest: { x: number; y: number; vx: number; vy: number };
  scoreHost: number;
  scoreGuest: number;
  goalFreeze: number;
  lastScorer: "host" | "guest" | null;
  winner: "host" | "guest" | null;
  sparks: Spark[];
};

export type AirHockeySnap = {
  matchId: string;
  px: number;
  py: number;
  hx: number;
  hy: number;
  gx: number;
  gy: number;
  sh: number;
  sg: number;
  gf: number;
  ls: "host" | "guest" | null;
  w: "host" | "guest" | null;
};

export type AirHockeyHud = {
  scoreHost: number;
  scoreGuest: number;
  goalBanner: "host" | "guest" | null;
};

// Virtual coordinate space: x in [0, 1.6], y in [0, 1.0]
const W = 1.6;
const H = 1.0;
const PUCK_R = 0.044;
const MALLET_R = 0.068;
const GOAL_HALF = 0.21;
const MAX_SPEED = 2.15;
const MAX_MALLET_VEL = 1.95;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clampVec = (vx: number, vy: number, max: number): [number, number] => {
  const s = Math.hypot(vx, vy);
  if (s <= max || s === 0) return [vx, vy];
  return [(vx / s) * max, (vy / s) * max];
};

function spawnSparks(sim: AirHockeySim, x: number, y: number, color: string, count = 10) {
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
    const spd = 0.35 + Math.random() * 0.85;
    sim.sparks.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 0.35, color });
  }
}

function resetPuck(sim: AirHockeySim, toward: "host" | "guest" | null) {
  sim.puck.x = W / 2 + (toward === "host" ? -0.14 : toward === "guest" ? 0.14 : 0);
  sim.puck.y = H / 2;
  sim.puck.vx = 0;
  sim.puck.vy = 0;
  sim.trail = [];
}

function resolveMalletHit(
  sim: AirHockeySim,
  mallet: { x: number; y: number; vx: number; vy: number },
  color: string,
) {
  const dx = sim.puck.x - mallet.x;
  const dy = sim.puck.y - mallet.y;
  const dist = Math.hypot(dx, dy);
  const minDist = PUCK_R + MALLET_R;
  if (dist >= minDist) return;

  // Fallback normal if exact overlap
  const nx = dist > 0.0001 ? dx / dist : mallet.x < W / 2 ? 1 : -1;
  const ny = dist > 0.0001 ? dy / dist : 0;

  // Clean separation without pushing puck through outer walls
  sim.puck.x = clamp(mallet.x + nx * (minDist + 0.003), PUCK_R + 0.012, W - PUCK_R - 0.012);
  sim.puck.y = clamp(mallet.y + ny * (minDist + 0.003), PUCK_R + 0.012, H - PUCK_R - 0.012);

  // If still overlapping because puck is wedged against wall, nudge mallet slightly back & pop puck toward center
  const postDist = Math.hypot(sim.puck.x - mallet.x, sim.puck.y - mallet.y);
  if (postDist < minDist * 0.92) {
    const toCenterX = W / 2 - sim.puck.x;
    const toCenterY = H / 2 - sim.puck.y;
    const cLen = Math.hypot(toCenterX, toCenterY) || 1;
    sim.puck.vx = (toCenterX / cLen) * 0.72;
    sim.puck.vy = (toCenterY / cLen) * 0.72;
    return;
  }

  // Clamp mallet velocity so ultra-fast mouse flicks feel punchy but never glitchy
  const [mvx, mvy] = clampVec(mallet.vx, mallet.vy, MAX_MALLET_VEL);
  const rvx = sim.puck.vx - mvx;
  const rvy = sim.puck.vy - mvy;
  const relNormal = rvx * nx + rvy * ny;
  if (relNormal < 0) {
    const bounce = 0.96;
    sim.puck.vx -= (1 + bounce) * relNormal * nx;
    sim.puck.vy -= (1 + bounce) * relNormal * ny;
  }
  sim.puck.vx += mvx * 0.38 + nx * 0.14;
  sim.puck.vy += mvy * 0.38 + ny * 0.14;

  const [cvx, cvy] = clampVec(sim.puck.vx, sim.puck.vy, MAX_SPEED);
  sim.puck.vx = cvx;
  sim.puck.vy = cvy;

  playGameSound("hit");
  spawnSparks(sim, mallet.x + nx * MALLET_R, mallet.y + ny * MALLET_R, color, 8);
}

/** Predicts puck Y when crossing `targetX`, reflecting accurately off top/bottom rails. */
function predictPuckY(puck: AirHockeySim["puck"], targetX: number): number {
  if (puck.vx <= 0.05 || puck.x >= targetX) return puck.y;
  const t = Math.min(1.1, (targetX - puck.x) / puck.vx);
  let y = puck.y + puck.vy * t;
  const minY = PUCK_R + 0.02;
  const maxY = H - PUCK_R - 0.02;
  const span = maxY - minY;
  // Reflect bounces cleanly into [minY, maxY]
  let rel = y - minY;
  if (span > 0) {
    rel = ((rel % (2 * span)) + 2 * span) % (2 * span);
    y = rel <= span ? minY + rel : maxY - (rel - span);
  }
  return clamp(y, minY, maxY);
}

function stepAiMallet(sim: AirHockeySim, dt: number, difficulty: GameDifficulty) {
  const speed = difficulty === "hard" ? 1.72 : difficulty === "medium" ? 1.28 : 0.85;
  const puckInAiHalf = sim.puck.x > W * 0.48;
  const defendX = W - 0.16;
  let targetX = defendX;
  let targetY = H / 2;

  if (puckInAiHalf) {
    if (sim.puck.x < sim.guest.x - 0.015) {
      // Strike through the puck toward the opponent's open goal corner
      const aimCornerY = sim.host.y > H / 2 ? H / 2 - 0.13 : H / 2 + 0.13;
      const toGoalX = 0 - sim.puck.x;
      const toGoalY = aimCornerY - sim.puck.y;
      const dist = Math.hypot(toGoalX, toGoalY) || 1;
      const behindOffset = difficulty === "hard" ? 0.025 : 0.012;
      targetX = clamp(sim.puck.x - (toGoalX / dist) * behindOffset, W / 2 + MALLET_R + 0.015, W - MALLET_R - 0.02);
      targetY = clamp(sim.puck.y - (toGoalY / dist) * behindOffset, MALLET_R + 0.02, H - MALLET_R - 0.02);
    } else {
      // Puck behind AI: swing smoothly around to the goal-side without own-goaling
      targetX = W - MALLET_R - 0.04;
      const avoid = sim.puck.y > H / 2 ? -0.17 : 0.17;
      targetY = clamp(sim.puck.y + avoid, MALLET_R + 0.03, H - MALLET_R - 0.03);
    }
  } else if (sim.puck.vx > 0.08) {
    // Predict incoming trajectory including wall bounces!
    targetX = defendX;
    const predY = predictPuckY(sim.puck, defendX);
    const accuracy = difficulty === "hard" ? 0.95 : difficulty === "medium" ? 0.78 : 0.55;
    targetY = clamp(lerp(H / 2, predY, accuracy), 0.14, H - 0.14);
  } else {
    targetX = W - 0.22;
    targetY = lerp(H / 2, sim.puck.y, 0.35);
  }

  const dx = targetX - sim.guest.x;
  const dy = targetY - sim.guest.y;
  const dist = Math.hypot(dx, dy);
  const maxStep = speed * dt;
  const prevX = sim.guest.x;
  const prevY = sim.guest.y;
  if (dist > 0.001) {
    const move = Math.min(dist, maxStep);
    sim.guest.x = clamp(sim.guest.x + (dx / dist) * move, W / 2 + MALLET_R + 0.01, W - MALLET_R - 0.01);
    sim.guest.y = clamp(sim.guest.y + (dy / dist) * move, MALLET_R + 0.01, H - MALLET_R - 0.01);
  }
  sim.guest.vx = (sim.guest.x - prevX) / dt;
  sim.guest.vy = (sim.guest.y - prevY) / dt;
}

export const airHockeyConfig: RealtimeSimConfig<AirHockeySim, AirHockeySnap, AirHockeyHud> = {
  gameId: "air-hockey",
  aspect: W / H,

  createSim: ({ matchSeq }) => ({
    matchId: `ah-${matchSeq}-${Date.now()}`,
    puck: { x: W / 2, y: H / 2, vx: 0, vy: 0 },
    trail: [],
    host: { x: 0.22, y: H / 2, vx: 0, vy: 0 },
    guest: { x: W - 0.22, y: H / 2, vx: 0, vy: 0 },
    scoreHost: 0,
    scoreGuest: 0,
    goalFreeze: 0.5,
    lastScorer: null,
    winner: null,
    sparks: [],
  }),

  step: (sim, dt, inputs: { host: PointerInput; guest: PointerInput }, opts) => {
    // Update sparks
    for (let i = sim.sparks.length - 1; i >= 0; i--) {
      const s = sim.sparks[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (s.life <= 0) sim.sparks.splice(i, 1);
    }

    if (sim.winner) return;

    // Move host mallet smoothly toward pointer (clamped to left half)
    const hTargetX = clamp(inputs.host.x * W, MALLET_R + 0.01, W / 2 - MALLET_R - 0.01);
    const hTargetY = clamp(inputs.host.y * H, MALLET_R + 0.01, H - MALLET_R - 0.01);
    const hPrevX = sim.host.x;
    const hPrevY = sim.host.y;
    const follow = Math.min(1, dt * 28);
    sim.host.x = lerp(sim.host.x, hTargetX, follow);
    sim.host.y = lerp(sim.host.y, hTargetY, follow);
    sim.host.vx = (sim.host.x - hPrevX) / dt;
    sim.host.vy = (sim.host.y - hPrevY) / dt;

    // Move guest mallet (friend or AI)
    if (opts.connected) {
      const gTargetX = clamp(inputs.guest.x * W, W / 2 + MALLET_R + 0.01, W - MALLET_R - 0.01);
      const gTargetY = clamp(inputs.guest.y * H, MALLET_R + 0.01, H - MALLET_R - 0.01);
      const gPrevX = sim.guest.x;
      const gPrevY = sim.guest.y;
      sim.guest.x = lerp(sim.guest.x, gTargetX, follow);
      sim.guest.y = lerp(sim.guest.y, gTargetY, follow);
      sim.guest.vx = (sim.guest.x - gPrevX) / dt;
      sim.guest.vy = (sim.guest.y - gPrevY) / dt;
    } else {
      stepAiMallet(sim, dt, opts.difficulty);
    }

    if (sim.goalFreeze > 0) {
      sim.goalFreeze = Math.max(0, sim.goalFreeze - dt);
      return;
    }

    // Sub-step puck physics 4× per frame for ultra-smooth ricochets & zero tunneling
    const subDt = dt / 4;
    for (let s = 0; s < 4; s++) {
      sim.puck.x += sim.puck.vx * subDt;
      sim.puck.y += sim.puck.vy * subDt;

      // Smooth air-cushion friction
      const drag = Math.pow(0.993, subDt * 60);
      sim.puck.vx *= drag;
      sim.puck.vy *= drag;

      // Top / bottom walls
      if (sim.puck.y < PUCK_R + 0.012) {
        sim.puck.y = PUCK_R + 0.012;
        sim.puck.vy = Math.abs(sim.puck.vy) * 0.92;
        playGameSound("wall");
        spawnSparks(sim, sim.puck.x, 0.012, "#ffffff", 4);
      } else if (sim.puck.y > H - PUCK_R - 0.012) {
        sim.puck.y = H - PUCK_R - 0.012;
        sim.puck.vy = -Math.abs(sim.puck.vy) * 0.92;
        playGameSound("wall");
        spawnSparks(sim, sim.puck.x, H - 0.012, "#ffffff", 4);
      }

      const inGoalMouth = Math.abs(sim.puck.y - H / 2) < GOAL_HALF - PUCK_R * 0.35;

      // Left wall / goal
      if (sim.puck.x < PUCK_R + 0.012) {
        if (inGoalMouth) {
          if (sim.puck.x < -PUCK_R * 0.45) {
            sim.scoreGuest += 1;
            sim.lastScorer = "guest";
            sim.goalFreeze = 1.05;
            spawnSparks(sim, 0.02, H / 2, "#ff375f", 20);
            playGameSound("score");
            if (sim.scoreGuest >= AIR_HOCKEY_WIN) sim.winner = "guest";
            else resetPuck(sim, "host");
            return;
          }
        } else {
          sim.puck.x = PUCK_R + 0.012;
          sim.puck.vx = Math.abs(sim.puck.vx) * 0.92;
          playGameSound("wall");
          spawnSparks(sim, 0.012, sim.puck.y, "#0a84ff", 4);
        }
      }

      // Right wall / goal
      if (sim.puck.x > W - PUCK_R - 0.012) {
        if (inGoalMouth) {
          if (sim.puck.x > W + PUCK_R * 0.45) {
            sim.scoreHost += 1;
            sim.lastScorer = "host";
            sim.goalFreeze = 1.05;
            spawnSparks(sim, W - 0.02, H / 2, "#0a84ff", 20);
            playGameSound("score");
            if (sim.scoreHost >= AIR_HOCKEY_WIN) sim.winner = "host";
            else resetPuck(sim, "guest");
            return;
          }
        } else {
          sim.puck.x = W - PUCK_R - 0.012;
          sim.puck.vx = -Math.abs(sim.puck.vx) * 0.92;
          playGameSound("wall");
          spawnSparks(sim, W - 0.012, sim.puck.y, "#ff375f", 4);
        }
      }

      resolveMalletHit(sim, sim.host, "#64d2ff");
      resolveMalletHit(sim, sim.guest, "#ff7a92");
    }

    sim.trail.push({ x: sim.puck.x, y: sim.puck.y });
    if (sim.trail.length > 10) sim.trail.shift();
  },

  toSnapshot: (sim) => ({
    matchId: sim.matchId,
    px: sim.puck.x,
    py: sim.puck.y,
    hx: sim.host.x,
    hy: sim.host.y,
    gx: sim.guest.x,
    gy: sim.guest.y,
    sh: sim.scoreHost,
    sg: sim.scoreGuest,
    gf: sim.goalFreeze,
    ls: sim.lastScorer,
    w: sim.winner,
  }),

  lerpSnapshot: (cur, tgt, a) => {
    // Snap cleanly on goal resets or new match
    if (cur.matchId !== tgt.matchId || Math.hypot(tgt.px - cur.px, tgt.py - cur.py) > 0.35) return tgt;
    return {
      ...tgt,
      px: lerp(cur.px, tgt.px, a),
      py: lerp(cur.py, tgt.py, a),
      hx: lerp(cur.hx, tgt.hx, a),
      hy: lerp(cur.hy, tgt.hy, a),
      gx: lerp(cur.gx, tgt.gx, a),
      gy: lerp(cur.gy, tgt.gy, a),
    };
  },

  render: (ctx, snap, { w, h }, role) => {
    const sx = w / W;
    const sy = h / H;
    const s = Math.min(sx, sy);

    // Embedded rink surface seamlessly matching WatchParty #101216 stage
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(22, 25, 30, 0.65)";
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, 8);
    ctx.fill();

    // Subtle air-table sheen
    const ice = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.65);
    ice.addColorStop(0, "rgba(100, 210, 255, 0.05)");
    ice.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = ice;
    ctx.fillRect(0, 0, w, h);

    // Center line & circle
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w / 2, 10);
    ctx.lineTo(w / 2, h - 10);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 0.14 * s, 0, Math.PI * 2);
    ctx.stroke();

    // Goal arcs & glowing goal mouths
    const gTop = (H / 2 - GOAL_HALF) * sy;
    const gBot = (H / 2 + GOAL_HALF) * sy;

    // Left goal (Host)
    ctx.strokeStyle = "rgba(10, 132, 255, 0.45)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, h / 2, GOAL_HALF * sy, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(10, 132, 255, 0.55)";
    ctx.fillRect(0, gTop, 6, gBot - gTop);

    // Right goal (Guest)
    ctx.strokeStyle = "rgba(255, 55, 95, 0.45)";
    ctx.beginPath();
    ctx.arc(w, h / 2, GOAL_HALF * sy, Math.PI / 2, (Math.PI * 3) / 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(255, 55, 95, 0.55)";
    ctx.fillRect(w - 6, gTop, 6, gBot - gTop);

    // Outer rink rail
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, w - 4, h - 4);

    // Subtle "SEN" label in player's half
    ctx.font = `600 ${Math.max(11, Math.round(h * 0.032))}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillStyle = role === "host" ? "rgba(10, 132, 255, 0.25)" : "rgba(255, 255, 255, 0.08)";
    ctx.fillText(role === "host" ? "SENİN ALANIN" : "SOL", w * 0.25, h - 14);
    ctx.fillStyle = role === "guest" ? "rgba(255, 55, 95, 0.25)" : "rgba(255, 255, 255, 0.08)";
    ctx.fillText(role === "guest" ? "SENİN ALANIN" : "SAĞ", w * 0.75, h - 14);

    // Draw mallet helper
    const drawMallet = (mx: number, my: number, color: string, inner: string, isMine: boolean) => {
      const cx = mx * sx;
      const cy = my * sy;
      const r = MALLET_R * s;
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = isMine ? 20 : 12;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.58, 0, Math.PI * 2);
      ctx.fillStyle = inner;
      ctx.fill();
      if (isMine) {
        ctx.strokeStyle = "rgba(255,255,255,0.65)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.85, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    };

    drawMallet(snap.hx, snap.hy, "#0a84ff", "#64d2ff", role === "host");
    drawMallet(snap.gx, snap.gy, "#ff375f", "#ff8da3", role === "guest");

    // Draw puck
    const pcx = snap.px * sx;
    const pcy = snap.py * sy;
    const pr = PUCK_R * s;
    ctx.save();
    ctx.shadowColor = "#ffd60a";
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.arc(pcx, pcy, pr, 0, Math.PI * 2);
    ctx.fillStyle = "#f7f8fa";
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#ffd60a";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();

    // Goal flash text
    if (snap.gf > 0.15 && snap.ls && !snap.w) {
      ctx.save();
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillRect(0, 0, w, h);
      ctx.font = `700 ${Math.round(h * 0.12)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = snap.ls === "host" ? "#64d2ff" : "#ff7a92";
      ctx.fillText("GOL!", w / 2, h / 2);
      ctx.restore();
    }
  },

  getHud: (snap) => ({
    scoreHost: snap.sh,
    scoreGuest: snap.sg,
    goalBanner: snap.gf > 0.1 && snap.ls ? snap.ls : null,
  }),

  getResult: (snap, names): MatchResult | null => {
    if (!snap.w) return null;
    const hostWon = snap.w === "host";
    const winnerName = hostWon ? names.hostName : names.guestName;
    return {
      matchId: snap.matchId,
      outcome: hostWon ? "host" : names.connected ? "guest" : "ai",
      title: `${winnerName} kazandı!`,
      subtitle: `Skor: ${snap.sh} – ${snap.sg}`,
    };
  },
};
