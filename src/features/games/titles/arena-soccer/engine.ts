import type { GameDifficulty, MatchResult } from "../../contracts";
import { playGameSound } from "../../sound";
import type { PointerInput, RealtimeSimConfig } from "../../use-realtime-canvas";

const W = 1.7;
const H = 1.0;
const FIELD_PAD = 0.055;
const CORNER_BEVEL = 0.11; // 45-degree beveled corners prevent corner ball/AI traps!
const GOAL_HALF = 0.185;
const PLAYER_R = 0.042;
const BALL_R = 0.028;
export const SOCCER_WIN_GOALS = 5;
const MATCH_DURATION = 120;

export type SoccerMode = "2v2" | "1v1";

export type SoccerPlayer = {
  id: "host" | "guest" | "ai1" | "ai2";
  team: "blue" | "red";
  x: number;
  y: number;
  vx: number;
  vy: number;
  kickAnim: number;
  stuckTimer: number;
  lastX: number;
  lastY: number;
  escapeTimer: number;
};

export type SoccerSim = {
  matchId: string;
  mode: SoccerMode;
  players: SoccerPlayer[];
  ball: { x: number; y: number; vx: number; vy: number };
  scoreBlue: number;
  scoreRed: number;
  timeLeft: number;
  goalFreeze: number;
  lastScorer: "blue" | "red" | null;
  winner: "team" | "host" | "guest" | "ai" | null;
};

export type SoccerSnap = {
  matchId: string;
  mode: SoccerMode;
  p: { id: SoccerPlayer["id"]; team: "blue" | "red"; x: number; y: number; k: number }[];
  bx: number;
  by: number;
  sb: number;
  sr: number;
  t: number;
  gf: number;
  ls: "blue" | "red" | null;
  w: SoccerSim["winner"];
};

export type SoccerHud = {
  mode: SoccerMode;
  scoreBlue: number;
  scoreRed: number;
  timeLeft: number;
  overtime: boolean;
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function makePlayers(mode: SoccerMode): SoccerPlayer[] {
  const mk = (id: SoccerPlayer["id"], team: "blue" | "red", x: number, y: number): SoccerPlayer => ({
    id,
    team,
    x,
    y,
    vx: 0,
    vy: 0,
    kickAnim: 0,
    stuckTimer: 0,
    lastX: x,
    lastY: y,
    escapeTimer: 0,
  });
  if (mode === "1v1") {
    return [mk("host", "blue", W * 0.27, H * 0.5), mk("guest", "red", W * 0.73, H * 0.5)];
  }
  return [
    mk("host", "blue", W * 0.28, H * 0.36),
    mk("guest", "blue", W * 0.28, H * 0.64),
    mk("ai1", "red", W * 0.72, H * 0.42),
    mk("ai2", "red", W * 0.87, H * 0.5),
  ];
}

function resetKickoff(sim: SoccerSim) {
  sim.ball = { x: W / 2, y: H / 2, vx: 0, vy: 0 };
  sim.players = makePlayers(sim.mode);
}

/** Deflect a circle smoothly off all 4 beveled pitch corners so nothing ever gets pinned. */
function resolveCornerBevels(ent: { x: number; y: number; vx: number; vy: number }, r: number, bounce: number) {
  const left = FIELD_PAD;
  const right = W - FIELD_PAD;
  const top = FIELD_PAD;
  const bot = H - FIELD_PAD;
  const c = CORNER_BEVEL;
  const invS2 = Math.SQRT1_2;

  const planes: [number, number, number, number][] = [
    // [px, py, nx, ny] pointing INWARD
    [left + c, top, invS2, invS2], // top-left
    [right - c, top, -invS2, invS2], // top-right
    [left + c, bot, invS2, -invS2], // bottom-left
    [right - c, bot, -invS2, -invS2], // bottom-right
  ];

  for (const [px, py, nx, ny] of planes) {
    const dist = (ent.x - px) * nx + (ent.y - py) * ny;
    if (dist < r) {
      const push = r - dist;
      ent.x += nx * push;
      ent.y += ny * push;
      const vn = ent.vx * nx + ent.vy * ny;
      if (vn < 0) {
        ent.vx -= (1 + bounce) * vn * nx;
        ent.vy -= (1 + bounce) * vn * ny;
      }
    }
  }
}

function tryKick(p: SoccerPlayer, ball: SoccerSim["ball"], power = 1.32): boolean {
  const dx = ball.x - p.x;
  const dy = ball.y - p.y;
  const dist = Math.hypot(dx, dy);
  if (dist > PLAYER_R + BALL_R + 0.04 || dist < 0.001) return false;
  ball.vx = (dx / dist) * power + p.vx * 0.28;
  ball.vy = (dy / dist) * power + p.vy * 0.28;
  p.kickAnim = 0.2;
  playGameSound("soccerKick");
  return true;
}

function moveToward(p: SoccerPlayer, tx: number, ty: number, speed: number, dt: number) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const dist = Math.hypot(dx, dy);
  if (dist > 0.014) {
    const desiredVx = (dx / dist) * speed;
    const desiredVy = (dy / dist) * speed;
    p.vx = lerp(p.vx, desiredVx, Math.min(1, dt * 11));
    p.vy = lerp(p.vy, desiredVy, Math.min(1, dt * 11));
  } else {
    p.vx *= Math.pow(0.8, dt * 60);
    p.vy *= Math.pow(0.8, dt * 60);
  }
  p.x += p.vx * dt;
  p.y += p.vy * dt;
}

function applyHumanControl(p: SoccerPlayer, input: PointerInput, ball: SoccerSim["ball"], dt: number) {
  const speed = 0.56;
  let ax = input.mx ?? 0;
  let ay = input.my ?? 0;

  if (ax === 0 && ay === 0 && input.down) {
    const dx = input.x * W - p.x;
    const dy = input.y * H - p.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.025) {
      ax = dx / d;
      ay = dy / d;
    }
  }

  const mag = Math.hypot(ax, ay);
  if (mag > 0.01) {
    p.vx = lerp(p.vx, (ax / mag) * speed, Math.min(1, dt * 14));
    p.vy = lerp(p.vy, (ay / mag) * speed, Math.min(1, dt * 14));
  } else {
    const fr = Math.pow(0.84, dt * 60);
    p.vx *= fr;
    p.vy *= fr;
  }

  p.x += p.vx * dt;
  p.y += p.vy * dt;

  if (input.special) {
    p.kickAnim = 0.18;
    tryKick(p, ball, 1.34);
  }
}

function stepAiBot(
  p: SoccerPlayer,
  ball: SoccerSim["ball"],
  allPlayers: SoccerPlayer[],
  role: "striker" | "keeper" | "teammate",
  difficulty: GameDifficulty,
  dt: number,
) {
  const spdMult = difficulty === "hard" ? 1.08 : difficulty === "medium" ? 0.92 : 0.74;
  const speed = 0.5 * spdMult;

  // Anti-deadlock stuck detector: if pinned near a wall or player, back off smoothly toward center!
  if (Math.hypot(p.x - p.lastX, p.y - p.lastY) < 0.003) {
    p.stuckTimer += dt;
    if (p.stuckTimer > 0.55) {
      p.escapeTimer = 0.45;
      p.stuckTimer = 0;
    }
  } else {
    p.stuckTimer = Math.max(0, p.stuckTimer - dt * 2);
  }
  p.lastX = p.x;
  p.lastY = p.y;

  if (p.escapeTimer > 0) {
    p.escapeTimer -= dt;
    moveToward(p, W / 2, H / 2, speed * 0.95, dt);
    return;
  }

  const leadT = difficulty === "hard" ? 0.14 : 0.08;
  const predX = clamp(ball.x + ball.vx * leadT, FIELD_PAD + 0.06, W - FIELD_PAD - 0.06);
  const predY = clamp(ball.y + ball.vy * leadT, FIELD_PAD + 0.06, H - FIELD_PAD - 0.06);

  if (role === "keeper") {
    const gkX = W - FIELD_PAD - 0.11;
    let interceptY = predY;
    if (ball.vx > 0.12 && ball.x < gkX) {
      const t = Math.min(0.85, (gkX - ball.x) / ball.vx);
      interceptY = ball.y + ball.vy * t;
    }
    const gkY = clamp(interceptY, H / 2 - GOAL_HALF + 0.03, H / 2 + GOAL_HALF - 0.03);

    if (ball.x > W * 0.72 && Math.abs(ball.y - H / 2) < 0.32 && ball.x < p.x + 0.02) {
      moveToward(p, predX + 0.04, predY, speed * 1.05, dt);
      if (Math.hypot(ball.x - p.x, ball.y - p.y) < PLAYER_R + BALL_R + 0.035 && ball.x <= p.x) {
        tryKick(p, ball, 1.32);
      }
    } else {
      moveToward(p, gkX, gkY, speed, dt);
    }
    return;
  }

  if (role === "teammate") {
    const host = allPlayers[0];
    const hostCloser = Math.hypot(host.x - ball.x, host.y - ball.y) < Math.hypot(p.x - ball.x, p.y - ball.y) - 0.07;
    if (hostCloser) {
      const supportX = ball.x < W * 0.45 ? FIELD_PAD + 0.2 : clamp(ball.x + 0.22, W * 0.45, W - 0.26);
      const supportY = host.y > H / 2 ? H * 0.28 : H * 0.72;
      moveToward(p, supportX, supportY, 0.46, dt);
    } else {
      const dx = W - FIELD_PAD - predX;
      const dy = H / 2 - predY;
      const d = Math.hypot(dx, dy) || 1;
      moveToward(
        p,
        clamp(predX - (dx / d) * 0.065, FIELD_PAD + 0.07, W - FIELD_PAD - 0.07),
        clamp(predY - (dy / d) * 0.065, FIELD_PAD + 0.07, H - FIELD_PAD - 0.07),
        0.48,
        dt,
      );
      if (ball.x > p.x - 0.01 && Math.hypot(ball.x - p.x, ball.y - p.y) < PLAYER_R + BALL_R + 0.035) {
        tryKick(p, ball, 1.24);
      }
    }
    return;
  }

  // Red AI Striker: aim for open corner, never pin against wall
  const blueDef = allPlayers.filter((pl) => pl.team === "blue");
  const avgBlueY = blueDef.reduce((acc, pl) => acc + pl.y, 0) / Math.max(1, blueDef.length);
  const goalX = FIELD_PAD;
  const goalY = avgBlueY > H / 2 ? H / 2 - GOAL_HALF * 0.5 : H / 2 + GOAL_HALF * 0.5;

  const toGoalX = goalX - predX;
  const toGoalY = goalY - predY;
  const gDist = Math.hypot(toGoalX, toGoalY) || 1;

  let targetX = predX - (toGoalX / gDist) * 0.068;
  let targetY = predY - (toGoalY / gDist) * 0.068;
  if (p.x < ball.x - 0.015) {
    targetX = ball.x + 0.09;
    targetY = ball.y > H / 2 ? ball.y - 0.13 : ball.y + 0.13;
  }

  moveToward(
    p,
    clamp(targetX, FIELD_PAD + 0.07, W - FIELD_PAD - 0.07),
    clamp(targetY, FIELD_PAD + 0.07, H - FIELD_PAD - 0.07),
    speed,
    dt,
  );
  if (Math.hypot(ball.x - p.x, ball.y - p.y) < PLAYER_R + BALL_R + 0.035 && ball.x < p.x + 0.01) {
    tryKick(p, ball, 1.18 + (difficulty === "hard" ? 0.22 : 0.08));
  }
}

export function createArenaSoccerConfig(mode: SoccerMode): RealtimeSimConfig<SoccerSim, SoccerSnap, SoccerHud> {
  return {
    gameId: "arena-soccer",
    aspect: W / H,

    createSim: ({ matchSeq }) => {
      const sim: SoccerSim = {
        matchId: `soc-${mode}-${matchSeq}-${Date.now()}`,
        mode,
        players: makePlayers(mode),
        ball: { x: W / 2, y: H / 2, vx: 0, vy: 0 },
        scoreBlue: 0,
        scoreRed: 0,
        timeLeft: MATCH_DURATION,
        goalFreeze: 0.6,
        lastScorer: null,
        winner: null,
      };
      return sim;
    },

    step: (sim, dt, inputs: { host: PointerInput; guest: PointerInput }, opts) => {
      if (sim.winner) return;

      for (const p of sim.players) {
        p.kickAnim = Math.max(0, p.kickAnim - dt);
      }

      if (sim.goalFreeze > 0) {
        sim.goalFreeze = Math.max(0, sim.goalFreeze - dt);
        return;
      }

      sim.timeLeft = Math.max(0, sim.timeLeft - dt);
      if (sim.timeLeft <= 0 && sim.scoreBlue !== sim.scoreRed) {
        if (sim.mode === "1v1") {
          sim.winner = sim.scoreBlue > sim.scoreRed ? "host" : opts.connected ? "guest" : "ai";
        } else {
          sim.winner = sim.scoreBlue > sim.scoreRed ? "team" : "ai";
        }
        return;
      }

      if (sim.mode === "1v1") {
        const [hostP, guestP] = sim.players;
        applyHumanControl(hostP, inputs.host, sim.ball, dt);
        if (opts.connected) {
          applyHumanControl(guestP, inputs.guest, sim.ball, dt);
        } else {
          stepAiBot(guestP, sim.ball, sim.players, "striker", opts.difficulty, dt);
        }
      } else {
        const [hostP, guestP, aiStriker, aiKeeper] = sim.players;
        applyHumanControl(hostP, inputs.host, sim.ball, dt);
        if (opts.connected) {
          applyHumanControl(guestP, inputs.guest, sim.ball, dt);
        } else {
          stepAiBot(guestP, sim.ball, sim.players, "teammate", opts.difficulty, dt);
        }
        stepAiBot(aiStriker, sim.ball, sim.players, "striker", opts.difficulty, dt);
        stepAiBot(aiKeeper, sim.ball, sim.players, "keeper", opts.difficulty, dt);
      }

      // Clamp players + bevel corners + clean impulse separation (zero ping-pong jitter!)
      for (const p of sim.players) {
        p.x = clamp(p.x, FIELD_PAD + PLAYER_R, W - FIELD_PAD - PLAYER_R);
        p.y = clamp(p.y, FIELD_PAD + PLAYER_R, H - FIELD_PAD - PLAYER_R);
        resolveCornerBevels(p, PLAYER_R, 0.2);
      }

      for (let iter = 0; iter < 2; iter++) {
        for (let i = 0; i < sim.players.length; i++) {
          for (let j = i + 1; j < sim.players.length; j++) {
            const a = sim.players[i];
            const b = sim.players[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const d = Math.hypot(dx, dy);
            const minD = PLAYER_R * 2;
            if (d > 0.0001 && d < minD) {
              const nx = dx / d;
              const ny = dy / d;
              const push = (minD - d) * 0.5;
              a.x -= nx * push;
              a.y -= ny * push;
              b.x += nx * push;
              b.y += ny * push;

              const rvx = b.vx - a.vx;
              const rvy = b.vy - a.vy;
              const vn = rvx * nx + rvy * ny;
              if (vn < 0) {
                const imp = -vn * 0.55;
                a.vx -= imp * nx;
                a.vy -= imp * ny;
                b.vx += imp * nx;
                b.vy += imp * ny;
              }
            }
          }
        }
      }

      // Ball physics (2 sub-steps for crisp post & player hits)
      const subDt = dt / 2;
      for (let s = 0; s < 2; s++) {
        sim.ball.x += sim.ball.vx * subDt;
        sim.ball.y += sim.ball.vy * subDt;
        const ballDrag = Math.pow(0.986, subDt * 60);
        sim.ball.vx *= ballDrag;
        sim.ball.vy *= ballDrag;

        // Player-Ball elastic impulse collisions
        for (const p of sim.players) {
          const dx = sim.ball.x - p.x;
          const dy = sim.ball.y - p.y;
          const d = Math.hypot(dx, dy);
          const minD = PLAYER_R + BALL_R;
          if (d > 0.0001 && d < minD) {
            const nx = dx / d;
            const ny = dy / d;
            sim.ball.x = p.x + nx * (minD + 0.002);
            sim.ball.y = p.y + ny * (minD + 0.002);
            const rvx = sim.ball.vx - p.vx;
            const rvy = sim.ball.vy - p.vy;
            const vn = rvx * nx + rvy * ny;
            if (vn < 0) {
              const bounce = 0.72;
              sim.ball.vx -= (1 + bounce) * vn * nx;
              sim.ball.vy -= (1 + bounce) * vn * ny;
            }
            sim.ball.vx += p.vx * 0.25;
            sim.ball.vy += p.vy * 0.25;
          }
        }

        // Beveled corners keep the ball alive & flowing!
        resolveCornerBevels(sim.ball, BALL_R, 0.82);

        // Top & bottom touchlines
        if (sim.ball.y < FIELD_PAD + BALL_R) {
          sim.ball.y = FIELD_PAD + BALL_R;
          sim.ball.vy = Math.abs(sim.ball.vy) * 0.82;
          playGameSound("wall");
        } else if (sim.ball.y > H - FIELD_PAD - BALL_R) {
          sim.ball.y = H - FIELD_PAD - BALL_R;
          sim.ball.vy = -Math.abs(sim.ball.vy) * 0.82;
          playGameSound("wall");
        }

        const inGoalY = Math.abs(sim.ball.y - H / 2) < GOAL_HALF - BALL_R * 0.2;

        // Left goal (Red scores)
        if (sim.ball.x < FIELD_PAD + BALL_R) {
          if (inGoalY) {
            if (sim.ball.x < FIELD_PAD - BALL_R * 0.4) {
              sim.scoreRed += 1;
              sim.lastScorer = "red";
              sim.goalFreeze = 1.25;
              playGameSound("soccerGoal");
              if (sim.scoreRed >= SOCCER_WIN_GOALS || sim.timeLeft <= 0) {
                sim.winner = sim.mode === "1v1" ? (opts.connected ? "guest" : "ai") : "ai";
              } else {
                resetKickoff(sim);
              }
              return;
            }
          } else {
            sim.ball.x = FIELD_PAD + BALL_R;
            sim.ball.vx = Math.abs(sim.ball.vx) * 0.84;
            playGameSound(Math.abs(Math.abs(sim.ball.y - H / 2) - GOAL_HALF) < 0.04 ? "soccerPost" : "wall");
          }
        }

        // Right goal (Blue scores)
        if (sim.ball.x > W - FIELD_PAD - BALL_R) {
          if (inGoalY) {
            if (sim.ball.x > W - FIELD_PAD + BALL_R * 0.4) {
              sim.scoreBlue += 1;
              sim.lastScorer = "blue";
              sim.goalFreeze = 1.25;
              playGameSound("soccerGoal");
              if (sim.scoreBlue >= SOCCER_WIN_GOALS || sim.timeLeft <= 0) {
                sim.winner = sim.mode === "1v1" ? "host" : "team";
              } else {
                resetKickoff(sim);
              }
              return;
            }
          } else {
            sim.ball.x = W - FIELD_PAD - BALL_R;
            sim.ball.vx = -Math.abs(sim.ball.vx) * 0.84;
            playGameSound(Math.abs(Math.abs(sim.ball.y - H / 2) - GOAL_HALF) < 0.04 ? "soccerPost" : "wall");
          }
        }
      }
    },

    toSnapshot: (sim) => ({
      matchId: sim.matchId,
      mode: sim.mode,
      p: sim.players.map((pl) => ({ id: pl.id, team: pl.team, x: pl.x, y: pl.y, k: pl.kickAnim })),
      bx: sim.ball.x,
      by: sim.ball.y,
      sb: sim.scoreBlue,
      sr: sim.scoreRed,
      t: sim.timeLeft,
      gf: sim.goalFreeze,
      ls: sim.lastScorer,
      w: sim.winner,
    }),

    lerpSnapshot: (cur, tgt, a) => {
      if (cur.matchId !== tgt.matchId || Math.hypot(tgt.bx - cur.bx, tgt.by - cur.by) > 0.35) return tgt;
      return {
        ...tgt,
        bx: lerp(cur.bx, tgt.bx, a),
        by: lerp(cur.by, tgt.by, a),
        p: tgt.p.map((tp, i) => {
          const cp = cur.p[i];
          return cp ? { ...tp, x: lerp(cp.x, tp.x, a), y: lerp(cp.y, tp.y, a) } : tp;
        }),
      };
    },

    render: (ctx, snap, { w, h }, role) => {
      const sx = w / W;
      const sy = h / H;
      const s = Math.min(sx, sy);

      ctx.clearRect(0, 0, w, h);

      // Striped dark emerald stadium pitch with beveled corners (embedded cleanly in stage!)
      const px = FIELD_PAD * sx;
      const py = FIELD_PAD * sy;
      const pw = (W - FIELD_PAD * 2) * sx;
      const ph = (H - FIELD_PAD * 2) * sy;
      const bev = CORNER_BEVEL * s;

      const drawPitchPath = () => {
        ctx.beginPath();
        ctx.moveTo(px + bev, py);
        ctx.lineTo(px + pw - bev, py);
        ctx.lineTo(px + pw, py + bev);
        ctx.lineTo(px + pw, py + ph - bev);
        ctx.lineTo(px + pw - bev, py + ph);
        ctx.lineTo(px + bev, py + ph);
        ctx.lineTo(px, py + ph - bev);
        ctx.lineTo(px, py + bev);
        ctx.closePath();
      };

      ctx.save();
      drawPitchPath();
      ctx.clip();

      ctx.fillStyle = "#113729";
      ctx.fillRect(px, py, pw, ph);
      const stripes = 10;
      const sw = pw / stripes;
      ctx.fillStyle = "rgba(255,255,255,0.03)";
      for (let i = 0; i < stripes; i += 2) ctx.fillRect(px + i * sw, py, sw, ph);

      // Center line, circle & penalty areas
      ctx.strokeStyle = "rgba(255,255,255,0.22)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(w / 2, py);
      ctx.lineTo(w / 2, py + ph);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 0.14 * s, 0, Math.PI * 2);
      ctx.stroke();
      const boxW = 0.21 * sx;
      const boxH = 0.5 * sy;
      ctx.strokeRect(px, h / 2 - boxH / 2, boxW, boxH);
      ctx.strokeRect(px + pw - boxW, h / 2 - boxH / 2, boxW, boxH);
      ctx.restore();

      // Pitch beveled boundary stroke
      drawPitchPath();
      ctx.strokeStyle = "rgba(255,255,255,0.25)";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Goal nets with crisp posts
      const gTop = (H / 2 - GOAL_HALF) * sy;
      const gH = GOAL_HALF * 2 * sy;
      ctx.fillStyle = "rgba(10, 132, 255, 0.16)";
      ctx.fillRect(4, gTop, px - 4, gH);
      ctx.strokeStyle = "rgba(10, 132, 255, 0.7)";
      ctx.strokeRect(4, gTop, px - 4, gH);

      ctx.fillStyle = "rgba(255, 69, 58, 0.16)";
      ctx.fillRect(px + pw, gTop, px - 4, gH);
      ctx.strokeStyle = "rgba(255, 69, 58, 0.7)";
      ctx.strokeRect(px + pw, gTop, px - 4, gH);

      // Players
      for (const pl of snap.p) {
        const cx = pl.x * sx;
        const cy = pl.y * sy;
        const r = PLAYER_R * s;
        const isMe = (role === "host" && pl.id === "host") || (role === "guest" && pl.id === "guest");
        const baseColor =
          pl.team === "blue" ? (pl.id === "host" ? "#0a84ff" : "#30d158") : "#ff453a";

        ctx.fillStyle = "rgba(0,0,0,0.4)";
        ctx.beginPath();
        ctx.ellipse(cx + 2, cy + 4, r, r * 0.85, 0, 0, Math.PI * 2);
        ctx.fill();

        if (pl.k > 0) {
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = baseColor;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isMe ? "#ffffff" : "rgba(0,0,0,0.45)";
        ctx.lineWidth = isMe ? 2.6 : 1.8;
        ctx.stroke();

        ctx.fillStyle = "#ffffff";
        ctx.font = `700 ${Math.max(10, Math.round(r * 0.72))}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const label = pl.id === "host" ? "1" : pl.id === "guest" ? "2" : pl.id === "ai2" ? "K" : "A";
        ctx.fillText(label, cx, cy + 0.5);
      }

      // 3D Soccer Ball
      const bx = snap.bx * sx;
      const by = snap.by * sy;
      const br = BALL_R * s;
      ctx.fillStyle = "rgba(0,0,0,0.42)";
      ctx.beginPath();
      ctx.ellipse(bx + 2, by + 4, br, br * 0.82, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f8fafc";
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = "#1e293b";
      ctx.beginPath();
      ctx.arc(bx, by, br * 0.36, 0, Math.PI * 2);
      ctx.fill();

      if (snap.gf > 0.15 && snap.ls && !snap.w) {
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        ctx.fillRect(0, 0, w, h);
        ctx.font = `700 ${Math.round(h * 0.12)}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = snap.ls === "blue" ? "#64d2ff" : "#ff6b6b";
        ctx.fillText("GOL!", w / 2, h / 2);
      }
    },

    getHud: (snap) => ({
      mode: snap.mode,
      scoreBlue: snap.sb,
      scoreRed: snap.sr,
      timeLeft: Math.ceil(snap.t),
      overtime: snap.t <= 0 && snap.sb === snap.sr,
    }),

    getResult: (snap, names): MatchResult | null => {
      if (!snap.w) return null;
      if (snap.mode === "1v1") {
        const hostWon = snap.w === "host";
        return {
          matchId: snap.matchId,
          outcome: snap.w,
          title: `${hostWon ? names.hostName : names.guestName} kazandı!`,
          subtitle: `Maç Skoru: ${snap.sb} – ${snap.sr}`,
        };
      }
      const won = snap.w === "team";
      return {
        matchId: snap.matchId,
        outcome: won ? "team" : "ai",
        title: won ? "Takım Kazandı!" : "AI Takımı Kazandı!",
        subtitle: `Maç Skoru: Takım ${snap.sb} – ${snap.sr} AI`,
      };
    },
  };
}

export const arenaSoccerConfig = createArenaSoccerConfig("2v2");
