// Team AI: formation shape, pressing and cover, carrier decisions (dribble,
// pass out of pressure, shoot), support runs, and goalkeeper positioning,
// rushing and diving saves. Writes each player's intent; actions run through
// players.js so AI and humans share the same mechanics.

import { PITCH, CENTER, GOAL, DIFFICULTIES, TACTICS } from './config.js';
import { clamp, dist, norm } from './rng.js';
import { anchorOf, attackDir, ownGoalX, targetGoalX, goalkeeper } from './world.js';
import { executePass, executeShot, startSlideTackle } from './players.js';

function nearestOpponent(state, p) {
  let best = null, bd = Infinity;
  for (const o of state.players) {
    if (o.team === p.team) continue;
    const d = dist(p.x, p.y, o.x, o.y);
    if (d < bd) { bd = d; best = o; }
  }
  return { player: best, dist: bd };
}

function moveIntent(p, tx, ty, sprint = false) {
  const d = dist(p.x, p.y, tx, ty);
  p.intent.move = d < 4 ? { x: 0, y: 0 } : norm(tx - p.x, ty - p.y);
  p.intent.sprint = sprint && d > 30;
}

// --- Goalkeeper -----------------------------------------------------------

function goalkeeperIntent(state, gk, dt) {
  const b = state.ball;
  const diff = DIFFICULTIES[state.difficulty];
  const dir = attackDir(state, gk.team);
  const lineX = ownGoalX(state, gk.team);
  const mouthTop = CENTER.y - GOAL.mouth / 2;
  const mouthBottom = CENTER.y + GOAL.mouth / 2;

  if (b.owner === gk && !state.gkHold) state.gkHold = { gk, t: 0.7 };
  if (state.gkHold && state.gkHold.gk === gk) { moveIntent(gk, gk.x, gk.y); return; }

  // Incoming shot? The keeper needs a beat to read it (difficulty reaction
  // time), then predicts where the ball crosses the goal line and dives.
  const towardGoal = dir > 0 ? b.vx < -160 : b.vx > 160;
  if (!b.owner && towardGoal) gk.shotSeenT = (gk.shotSeenT ?? 0) + dt;
  else gk.shotSeenT = 0;
  if (!b.owner && towardGoal && Math.abs(b.x - lineX) < 320 && gk.shotSeenT > diff.react * 0.85) {
    const tCross = (lineX - b.x) / b.vx;
    if (tCross > 0 && tCross < 0.55) {
      // Keepers misread placement a little; better keepers misread less.
      const readErr = { Amateur: 44, Pro: 34, Legend: 22 }[state.difficulty] ?? 34;
      const yPred = b.y + b.vy * tCross + (state.rng() * 2 - 1) * readErr;
      if (yPred > mouthTop - 34 && yPred < mouthBottom + 34 && gk.state === 'play') {
        const targetY = clamp(yPred, mouthTop + 6, mouthBottom - 6);
        const targetX = lineX + dir * 8;
        const diveDist = dist(gk.x, gk.y, targetX, targetY);
        const reach = diff.gkReach + diveDist * 0.4;
        if (Math.abs(targetY - gk.y) < reach + 24) {
          gk.state = 'dive';
          gk.stateT = 0.52;
          // Time the dive to arrive at the intercept point as the ball does.
          gk.diveTX = targetX;
          gk.diveTY = targetY;
          gk.diveSpeed = clamp(diveDist / Math.max(tCross, 0.16), 140, 235);
          gk.face = Math.atan2(targetY - gk.y, targetX - gk.x);
          return;
        }
      }
    }
  }

  // Rush a loose, slow ball inside the box when clearly first to it.
  const inBox = Math.abs(b.x - lineX) < 170 && Math.abs(b.y - CENTER.y) < 190;
  if (!b.owner && inBox && Math.hypot(b.vx, b.vy) < 190) {
    const myDist = dist(gk.x, gk.y, b.x, b.y);
    const opp = nearestOpponent(state, gk);
    if (myDist < 120 && myDist < opp.dist + 10) { moveIntent(gk, b.x, b.y, true); return; }
  }

  // Default: guard the angle — on the ball-to-goal line, a step off the line,
  // further out the closer the ball gets.
  const ballDist = Math.abs(b.x - lineX);
  const out = clamp(46 - ballDist * 0.05, 10, 40);
  const gy = clamp(CENTER.y + (b.y - CENTER.y) * 0.48, mouthTop - 14, mouthBottom + 14);
  moveIntent(gk, lineX + dir * out, gy, Math.abs(gy - gk.y) > 60);
}

// --- Carrier decisions ------------------------------------------------------

// Carrier decisions run on a think tick; steering runs every step.
function carrierDecide(state, p) {
  const goalX = targetGoalX(state, p.team);
  const distGoal = dist(p.x, p.y, goalX, CENTER.y);
  const opp = nearestOpponent(state, p);
  const angleOk = Math.abs(p.y - CENTER.y) < 210;

  const inRange = distGoal < 392 && angleOk;
  const openLongShot = distGoal < 440 && angleOk && opp.dist > 95 && state.rng() < 0.35;
  if ((inRange || openLongShot) && p.kickCd <= 0) {
    const err = DIFFICULTIES[state.difficulty].shotErr * 130 * (state.rng() * 2 - 1);
    executeShot(state, p, 0.55 + state.rng() * 0.4, err);
    return;
  }
  const pressured = opp.dist < 44;
  const laneBlocked = opp.player && dist(p.x + Math.cos(p.face) * 40, p.y + Math.sin(p.face) * 40, opp.player.x, opp.player.y) < 34;
  if ((pressured || laneBlocked) && p.kickCd <= 0) {
    executePass(state, p);
  }
}

function carrierSteer(state, p) {
  const goalX = targetGoalX(state, p.team);
  const opp = nearestOpponent(state, p);
  // Dribble: head for goal, veering away from the nearest defender, sprint
  // only into open grass so stamina lasts.
  let tx = goalX, ty = CENTER.y + (p.y < CENTER.y ? -30 : 30);
  if (opp.player && opp.dist < 85) {
    const away = norm(p.x - opp.player.x, p.y - opp.player.y);
    tx += away.x * 130; ty += away.y * 130;
  }
  const openAhead = !opp.player || opp.dist > 64;
  moveIntent(p, tx, clamp(ty, PITCH.y + 20, PITCH.y + PITCH.h - 20), openAhead && p.stamina > 0.22);
}

// --- Off-ball shape, pressing, support -------------------------------------

function offBallIntent(state, p) {
  const b = state.ball;
  const dir = attackDir(state, p.team);
  const tactic = TACTICS[state.tactics[p.team]];
  const anchor = anchorOf(state, p);
  const myTeamHasBall = b.owner && b.owner.team === p.team;
  const loose = !b.owner;

  if (loose) {
    // Chase a loose ball: the intended receiver and each team's nearest man.
    const mates = state.players.filter((q) => q.team === p.team && q.role !== 'GK');
    const nearest = mates.reduce((a, q) => (dist(q.x, q.y, b.x, b.y) < dist(a.x, a.y, b.x, b.y) ? q : a), mates[0]);
    if (p === nearest || p === b.intendedReceiver) {
      moveIntent(p, b.x + b.vx * 0.25, b.y + b.vy * 0.25, true);
      return;
    }
    moveIntent(p, anchor.x, anchor.y);
    return;
  }

  if (myTeamHasBall) {
    // Support: forwards push beyond the ball, the nearest midfielder runs
    // ahead of the carrier into the open lane, the other offers an angle.
    let tx = anchor.x, ty = anchor.y;
    if (p.role === 'FW') tx += dir * 85;
    if (p.role === 'MF') {
      const carrier = b.owner;
      const mfs = state.players.filter((q) => q.team === p.team && q.role === 'MF');
      const runner = mfs.reduce((a, q) => (dist(q.x, q.y, carrier.x, carrier.y) < dist(a.x, a.y, carrier.x, carrier.y) ? q : a), mfs[0]);
      const side = p.fy < 0.5 ? -1 : 1;
      if (p === runner) { tx = carrier.x + dir * 125; ty = carrier.y + side * 70; }
      else { tx = carrier.x + dir * 35; ty = carrier.y + side * 105; }
    }
    moveIntent(p, clamp(tx, PITCH.x + 14, PITCH.x + PITCH.w - 14), clamp(ty, PITCH.y + 16, PITCH.y + PITCH.h - 16), dist(p.x, p.y, tx, ty) > 110);
    return;
  }

  // Defending: nearest presses the carrier, second cuts the lane to goal,
  // the rest hold shape — but only press above the tactic's press line.
  const carrier = b.owner;
  const mates = state.players.filter((q) => q.team === p.team && q.role !== 'GK' && q.state === 'play');
  const sorted = [...mates].sort((a, q) => dist(a.x, a.y, carrier.x, carrier.y) - dist(q.x, q.y, carrier.x, carrier.y));
  const ballFx = dir > 0 ? (b.x - PITCH.x) / PITCH.w : 1 - (b.x - PITCH.x) / PITCH.w;
  const shouldPress = ballFx < tactic.pressLine + 0.25;
  if (p === sorted[0] && shouldPress) {
    moveIntent(p, carrier.x + carrier.vx * 0.18, carrier.y + carrier.vy * 0.18, p.stamina > 0.15);
    // Slide when close and the carrier has knocked the ball ahead. The
    // chance is a per-second rate, scaled by the step length.
    const d = dist(p.x, p.y, carrier.x, carrier.y);
    const diff = DIFFICULTIES[state.difficulty];
    const rate = 1.7 * diff.tackle + (carrier.intent.sprint ? 0.7 : 0);
    if (d < 32 && p.kickCd <= 0 && state.rng() < rate * state.dt) {
      startSlideTackle(state, p);
      p.kickCd = 1.3;
    }
    return;
  }
  if (p === sorted[1] && shouldPress) {
    const gx = ownGoalX(state, p.team);
    moveIntent(p, (carrier.x + gx) / 2, (carrier.y + CENTER.y) / 2, false);
    return;
  }
  moveIntent(p, anchor.x, anchor.y);
}

// --- Entry point -------------------------------------------------------------

export function computeAiIntents(state, dt, humanTeams) {
  for (const p of state.players) {
    if (humanTeams.has(p.team) && p === state.controlled[p.team]) continue;
    if (p.state !== 'play') continue;
    p.thinkT -= dt;
    if (p.role === 'GK') { goalkeeperIntent(state, p, dt); continue; }
    if (state.ball.owner === p) {
      if (p.thinkT <= 0) { carrierDecide(state, p); p.thinkT = DIFFICULTIES[state.difficulty].react * (0.7 + state.rng() * 0.6); }
      if (state.ball.owner === p) carrierSteer(state, p);
    } else {
      offBallIntent(state, p);
    }
  }
}
