// Player mechanics: movement with stamina, dribbling, lead passes, charged
// shots that rise, and sliding tackles. AI and humans both act through the
// same intent shape: { move:{x,y}, sprint, pass, tackle, shootHeld, shootUp }.

import { PITCH, CENTER, SPEEDS, PLAYER_R, BALL_R, DIFFICULTIES } from './config.js';
import { clamp, dist, norm } from './rng.js';
import { launchBall } from './ball.js';
import { attackDir, targetGoalX } from './world.js';
import * as say from './commentary.js';
import { playKick, playTackle } from './audio.js';

export function staminaSpeedFactor(p) {
  return 0.70 + 0.30 * p.stamina;
}

function drainOrRecover(p, sprinting, dt) {
  if (sprinting && p.stamina > 0.02) p.stamina = Math.max(0, p.stamina - 0.24 * dt);
  else p.stamina = Math.min(1, p.stamina + (p.intent.move.x || p.intent.move.y ? 0.10 : 0.16) * dt);
}

// Pick the pass target: the teammate who best fits the passer's aim direction
// and is most open, then lead him so the ball travels into his run.
export function choosePassTarget(state, passer, aim) {
  const dir = attackDir(state, passer.team);
  let best = null, bestScore = -Infinity;
  for (const mate of state.players) {
    if (mate.team !== passer.team || mate === passer || mate.role === 'GK') continue;
    const d = dist(passer.x, passer.y, mate.x, mate.y);
    if (d < 30) continue;
    const toMate = norm(mate.x - passer.x, mate.y - passer.y);
    const aimFit = aim ? toMate.x * aim.x + toMate.y * aim.y : toMate.x * dir;
    let openness = 90;
    for (const opp of state.players) {
      if (opp.team === passer.team) continue;
      openness = Math.min(openness, dist(mate.x, mate.y, opp.x, opp.y));
    }
    const forward = (mate.x - passer.x) * dir;
    const score = aimFit * 140 + openness * 0.9 + forward * 0.45 - d * 0.08;
    if (score > bestScore) { bestScore = score; best = mate; }
  }
  return best;
}

export function executePass(state, passer, aim = null) {
  const target = choosePassTarget(state, passer, aim);
  if (!target) return false;
  const travel = dist(passer.x, passer.y, target.x, target.y) / SPEEDS.pass;
  const leadX = target.x + target.vx * travel * 0.85;
  const leadY = target.y + target.vy * travel * 0.85;
  launchBall(state, passer, leadX, leadY, SPEEDS.pass, 0);
  state.ball.intendedReceiver = target;
  passer.kickCd = 0.25;
  playKick(0.35);
  return true;
}

// Shoot at the target goal: aim away from the keeper (wider with more
// charge), power from the charge, and give the ball height so the shot
// visibly rises. aimErrPx lets AI shooters miss like humans do.
export function executeShot(state, shooter, charge = 0.6, aimErrPx = 0) {
  const goalX = targetGoalX(state, shooter.team);
  const gk = state.players.find((p) => p.team !== shooter.team && p.role === 'GK');
  const aimY = CENTER.y + (gk && gk.y < CENTER.y ? 1 : -1) * (32 + charge * 16) + aimErrPx;
  const distGoal = dist(shooter.x, shooter.y, goalX, CENTER.y);
  const pointBlank = distGoal < 220 ? 1.15 : 1;
  const speed = (SPEEDS.shotMin + (SPEEDS.shotMax - SPEEDS.shotMin) * charge) * (0.82 + 0.18 * shooter.stamina) * pointBlank;
  const rise = 40 + charge * 95;
  launchBall(state, shooter, goalX, aimY, speed, rise);
  state.ball.struckT = 0.12; // just struck: leaves the boot cleanly
  state.ball.intendedReceiver = null;
  state.ball.shotBy = shooter;
  shooter.kickCd = 0.3;
  state.stats.shots[shooter.team === 'blue' ? 0 : 1]++;
  say.onShot(state, shooter);
  playKick(0.5 + charge * 0.5);
}

// Start a sliding tackle: a short lunge along the move direction (or facing).
export function startSlideTackle(state, p) {
  if (p.state !== 'play' || p.kickCd > 0) return;
  const mv = p.intent.move;
  const d = (mv.x || mv.y) ? norm(mv.x, mv.y) : { x: Math.cos(p.face), y: Math.sin(p.face) };
  p.state = 'slide';
  p.stateT = 0.30;
  p.vx = d.x * SPEEDS.tackleLunge;
  p.vy = d.y * SPEEDS.tackleLunge;
  p.face = Math.atan2(d.y, d.x);
  playTackle();
}

// Resolve a sliding tackle against the ball carrier. Returns 'won' | 'foul' | null.
export function resolveSlide(state, p) {
  const b = state.ball;
  if (b.owner && b.owner.team !== p.team && dist(p.x, p.y, b.owner.x, b.owner.y) < PLAYER_R * 2 + 16) {
    const ballDist = dist(p.x, p.y, b.x, b.y);
    // A sprinting carrier knocks the ball ahead, so slides whiff more often.
    const whiff = b.owner.intent.sprint && state.rng() < 0.3;
    if (!whiff && ballDist < PLAYER_R + BALL_R + 10) {
      // Clean: knock the ball loose toward the tackler's team.
      const dir = attackDir(state, p.team);
      b.owner = null; b.loose = true; b.lastTouch = p.team;
      b.vx = dir * 120 + (state.rng() - 0.5) * 60;
      b.vy = (state.rng() - 0.5) * 120;
      b.intendedReceiver = null;
      state.stats.tackles[p.team === 'blue' ? 0 : 1]++;
      say.onTackle(state, p);
      return 'won';
    }
    // Late: took the player, not the ball.
    if (state.rng() < 0.55) return 'foul';
  }
  if (!b.owner && dist(p.x, p.y, b.x, b.y) < PLAYER_R + BALL_R + 10 && b.z < 8) {
    b.owner = p; b.loose = false; b.lastTouch = p.team;
    return 'won';
  }
  return null;
}

// One simulation step for every player: states, movement, stamina, ball
// carrying, charge shots, and loose-ball pickups.
export function stepPlayers(state, dt) {
  const b = state.ball;
  const diff = DIFFICULTIES[state.difficulty];

  for (const p of state.players) {
    p.kickCd = Math.max(0, p.kickCd - dt);
    if (p.state === 'down') {
      p.stateT -= dt;
      p.vx *= 0.8; p.vy *= 0.8;
      if (p.stateT <= 0) p.state = 'play';
      continue;
    }
    if (p.state === 'slide') {
      p.stateT -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      const verdict = resolveSlide(state, p);
      if (verdict === 'foul') { state.pendingFoul = p; }
      if (p.stateT <= 0) { p.state = 'down'; p.stateT = 0.65; }
      continue;
    }
    if (p.state === 'dive') {
      p.stateT -= dt;
      const step = (p.diveSpeed ?? 260) * dt;
      const d = dist(p.x, p.y, p.diveTX ?? p.x, p.diveTY ?? p.y);
      if (d > 0.5) {
        const n = norm((p.diveTX ?? p.x) - p.x, (p.diveTY ?? p.y) - p.y);
        const move = Math.min(step, d);
        p.x += n.x * move; p.y += n.y * move;
      }
      if (p.stateT <= 0) { p.state = 'down'; p.stateT = 0.45; }
      continue;
    }

    const mv = p.intent.move;
    const sprinting = p.intent.sprint && p.stamina > 0.03 && (mv.x || mv.y);
    drainOrRecover(p, sprinting, dt);
    const baseSpeed = (p.role === 'GK' ? SPEEDS.gk : SPEEDS.walk) * (p.isHuman ? 1 : diff.aiSpeed);
    const speed = (sprinting ? SPEEDS.sprint : baseSpeed) * staminaSpeedFactor(p) * (p.charging ? 0.45 : 1);
    p.vx = mv.x * speed;
    p.vy = mv.y * speed;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (mv.x || mv.y) p.face = Math.atan2(mv.y, mv.x);
    p.x = clamp(p.x, PITCH.x - 20, PITCH.x + PITCH.w + 20);
    p.y = clamp(p.y, PITCH.y - 14, PITCH.y + PITCH.h + 14);
  }

  // Body contact: players cannot overlap; a carrier run into a set defender
  // can be dispossessed, which is why shaping a move beats chasing.
  for (let i = 0; i < state.players.length; i++) {
    for (let j = i + 1; j < state.players.length; j++) {
      const a = state.players[i], c = state.players[j];
      const d = dist(a.x, a.y, c.x, c.y);
      if (d < PLAYER_R * 2 - 2 && d > 0.01) {
        const push = (PLAYER_R * 2 - 2 - d) / 2;
        const n = norm(c.x - a.x, c.y - a.y);
        a.x -= n.x * push; a.y -= n.y * push;
        c.x += n.x * push; c.y += n.y * push;
      }
    }
  }

  // Ball carrying: the ball sits ahead of the carrier, knocked further ahead
  // at sprint speed (easier to tackle, faster to move).
  if (b.owner) {
    const o = b.owner;
    const knock = o.intent.sprint ? 27 : 16;
    const tx = o.x + Math.cos(o.face) * knock;
    const ty = o.y + Math.sin(o.face) * knock;
    b.x += (tx - b.x) * Math.min(1, dt * 18);
    b.y += (ty - b.y) * Math.min(1, dt * 18);
    b.z = 0; b.vx = o.vx; b.vy = o.vy;
    b.trail.length = 0;
  } else if (state.phase === 'play') {
    // Loose-ball pickup and first-touch control: the closest player in
    // reach takes it, so neither team wins ties by list order. A shot that
    // was just struck cannot be smothered at birth, and a hot ball only
    // deflects off a player standing in its path.
    b.struckT = Math.max(0, (b.struckT ?? 0) - dt);
    const speed = Math.hypot(b.vx, b.vy);
    let taker = null, takerDist = Infinity;
    if (b.struckT <= 0) {
      for (const p of state.players) {
        if (p.state !== 'play' || p.kickCd > 0.05) continue;
        const d = dist(p.x, p.y, b.x, b.y);
        if (d < PLAYER_R + BALL_R + 3 && b.z < 14 && d < takerDist) { taker = p; takerDist = d; }
      }
    }
    if (taker) {
      if (speed < 300) {
        b.owner = taker; b.loose = false; b.lastTouch = taker.team; b.intendedReceiver = null;
        b.vx = 0; b.vy = 0; b.vz = 0; b.z = 0;
      } else if (b.vx * (taker.x - b.x) + b.vy * (taker.y - b.y) > 0) {
        // Too hot to control: deflects off the player in its path.
        const n = norm(b.x - taker.x, b.y - taker.y);
        b.vx = n.x * speed * 0.35; b.vy = n.y * speed * 0.35;
        b.lastTouch = taker.team;
      }
    }
  }
}
