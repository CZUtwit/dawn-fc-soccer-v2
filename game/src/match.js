// Match orchestration: phases (kickoff, play, goal, restart, halftime,
// fulltime), human-control application, goalkeeper save resolution, restart
// execution and the match clock.

import { PITCH, CENTER, GOAL, BALL_R } from './config.js';
import { clamp, dist } from './rng.js';
import { resetKickoff, attackDir, ownGoalX, goalkeeper } from './world.js';
import { stepBall, scoringTeam, launchBall } from './ball.js';
import { stepPlayers, executePass, executeShot, startSlideTackle } from './players.js';
import { computeAiIntents } from './ai.js';
import { burstConfetti, rippleNet, showBanner, exciteCrowd, stepEffects } from './effects.js';
import * as say from './commentary.js';
import { playWhistle, playGoal, playPost, playSave, setCrowdExcitement } from './audio.js';

const other = (team) => (team === 'blue' ? 'red' : 'blue');
const teamIdx = (team) => (team === 'blue' ? 0 : 1);

function updateControlled(state, team) {
  const b = state.ball;
  if (b.owner && b.owner.team === team) { state.controlled[team] = b.owner; return; }
  const candidates = state.players.filter((p) => p.team === team && p.role !== 'GK' && p.state === 'play');
  if (!candidates.length) return;
  const nearest = candidates.reduce((a, p) => (dist(p.x, p.y, b.x, b.y) < dist(a.x, a.y, b.x, b.y) ? p : a), candidates[0]);
  const current = state.controlled[team];
  if (!current || current.state !== 'play' || dist(nearest.x, nearest.y, b.x, b.y) < dist(current.x, current.y, b.x, b.y) - 18) {
    state.controlled[team] = nearest;
  }
}

function applyHumanIntent(state, team, input, dt) {
  const p = state.controlled[team];
  if (!p) return;
  if (input.tactics) {
    const order = ['BALANCED', 'ATTACK', 'DEFEND'];
    const next = order[(order.indexOf(state.tactics[team]) + 1) % order.length];
    state.tactics[team] = next;
    say.onTactics(state, team, next);
  }
  if (p.state !== 'play') return;
  p.intent.move = input.move;
  p.intent.sprint = input.sprint;
  const hasBall = state.ball.owner === p;
  if (hasBall) {
    if (input.shootDown) { p.charging = true; p.charge = 0; }
    if (p.charging) {
      p.charge = Math.min(1, p.charge + dt / 0.55);
      if (input.shootUp || p.charge >= 1) {
        executeShot(state, p, 0.25 + p.charge * 0.75);
        p.charging = false; p.charge = 0;
      }
    } else if (input.pass) {
      const aim = (input.move.x || input.move.y) ? input.move : null;
      executePass(state, p, aim);
    }
  } else {
    p.charging = false; p.charge = 0;
  }
  if (input.tackle && p.state === 'play') {
    startSlideTackle(state, p);
    p.kickCd = Math.max(p.kickCd, 1.1);
  }
}

// A diving keeper meets the ball: catch slow shots, parry hard ones away.
function resolveGoalkeeperSaves(state) {
  const b = state.ball;
  if (b.owner) return;
  for (const team of ['blue', 'red']) {
    const gk = goalkeeper(state, team);
    if (!gk || gk.state !== 'dive') continue;
    const handsX = gk.x + Math.cos(gk.face) * 14;
    const handsY = gk.y + Math.sin(gk.face) * 14;
    if (b.z > GOAL.barZ + 6) continue; // sailing over the bar: not saveable
    const dir = attackDir(state, team);
    const movingTowardGoal = dir > 0 ? b.vx < -60 : b.vx > 60;
    if (!movingTowardGoal) continue;
    if (dist(handsX, handsY, b.x, b.y) > 16 && dist(gk.x, gk.y, b.x, b.y) > 14) continue;
    const speed = Math.hypot(b.vx, b.vy);
    state.stats.saves[teamIdx(team)]++;
    exciteCrowd(state.fx, 0.4);
    playSave();
    gk.state = 'down'; gk.stateT = 0.45; // the dive ends with the save
    if (speed < 410) {
      b.owner = gk; b.loose = false; b.lastTouch = team;
      b.vx = 0; b.vy = 0; b.vz = 0; b.z = 0; b.intendedReceiver = null;
      state.gkHold = { gk, t: 1.0 };
      say.onCatch(state, gk);
    } else {
      const dir = attackDir(state, team);
      b.vx = dir * 240;
      b.vy = (b.y < CENTER.y ? -1 : 1) * 230;
      b.vz = 55; b.z = Math.max(b.z, 2);
      b.lastTouch = team;
      say.onSave(state, gk);
    }
    return;
  }
}

function beginRestart(state, kind, team, x, y) {
  state.phase = 'restart';
  state.phaseT = 0;
  state.restart = { kind, team, x, y };
  state.ball.x = x; state.ball.y = y; state.ball.z = 0;
  state.ball.vx = 0; state.ball.vy = 0; state.ball.vz = 0;
  state.ball.owner = null; state.ball.loose = true;
  if (kind === 'corner') say.onCorner(state, team);
  if (kind === 'throw') say.onThrowIn(state, team);
  if (kind === 'goalkick') say.onGoalKick(state, team);
  playWhistle(1);
}

function executeRestart(state) {
  const r = state.restart;
  const dir = attackDir(state, r.team);
  if (r.kind === 'goalkick') {
    const gk = goalkeeper(state, r.team);
    gk.x = r.x; gk.y = r.y;
    state.ball.owner = gk; state.ball.loose = false;
    executePass(state, gk, { x: dir, y: 0 });
  } else if (r.kind === 'corner') {
    const taker = nearestOutfield(state, r.team, r.x, r.y);
    taker.x = r.x - dir * 8; taker.y = r.y;
    state.ball.owner = taker; state.ball.loose = false;
    const goalX = dir > 0 ? PITCH.x + PITCH.w : PITCH.x;
    launchBall(state, taker, goalX - dir * 115, CENTER.y + (state.rng() - 0.5) * 70, 310, 130);
  } else {
    const taker = nearestOutfield(state, r.team, r.x, r.y);
    taker.x = r.x; taker.y = r.y;
    state.ball.owner = taker; state.ball.loose = false;
    executePass(state, taker, { x: dir * 0.4, y: r.y < CENTER.y ? 1 : -1 });
  }
  state.restart = null;
  state.phase = 'play';
}

function nearestOutfield(state, team, x, y) {
  return state.players
    .filter((p) => p.team === team && p.role !== 'GK')
    .reduce((a, p) => (dist(p.x, p.y, x, y) < dist(a.x, a.y, x, y) ? p : a));
}

function onGoalScored(state, side) {
  const scorerTeam = scoringTeam(state, side);
  const scorer = state.ball.shotBy && state.ball.shotBy.team === scorerTeam
    ? state.ball.shotBy
    : state.players.find((p) => p.team === scorerTeam && p.num === 9);
  state.score[teamIdx(scorerTeam)]++;
  state.lastScorer = scorerTeam;
  state.phase = 'goal';
  state.phaseT = 0;
  const goalX = side === 'left' ? PITCH.x : PITCH.x + PITCH.w;
  burstConfetti(state.fx, state.rng, goalX, state.ball.y, 190);
  rippleNet(state.fx, side);
  exciteCrowd(state.fx, 1);
  state.fx.shake = 0.7;
  showBanner(state.fx, 'GOAL!', `No.${scorer.num} scores · DAWN ${state.score[0]}–${state.score[1]} CRIMSON`, 2.6, 'goal');
  say.onGoal(state, scorer);
  playGoal();
  playWhistle(1);
  state.ball.shotBy = null;
}

function handleBallEvent(state, event) {
  const b = state.ball;
  if (event === 'goal-left' || event === 'goal-right') { onGoalScored(state, event === 'goal-left' ? 'left' : 'right'); return; }
  if (event === 'post') { playPost(); say.onPost(state); exciteCrowd(state.fx, 0.3); return; }
  if (event === 'bar') { playPost(); say.onNearMiss(state); exciteCrowd(state.fx, 0.3); return; }
  if (event === 'out-side') {
    const team = other(b.lastTouch ?? 'blue');
    beginRestart(state, 'throw', team, clamp(b.x, PITCH.x + 20, PITCH.x + PITCH.w - 20), b.y < CENTER.y ? PITCH.y + 4 : PITCH.y + PITCH.h - 4);
    return;
  }
  if (event === 'out-end') {
    const defending = b.x < CENTER.x ? (state.half === 1 ? 'blue' : 'red') : (state.half === 1 ? 'red' : 'blue');
    const goalX = b.x < CENTER.x ? PITCH.x : PITCH.x + PITCH.w;
    if (b.lastTouch === defending) {
      const cy = b.y < CENTER.y ? PITCH.y + 8 : PITCH.y + PITCH.h - 8;
      beginRestart(state, 'corner', other(defending), goalX + (goalX === PITCH.x ? 8 : -8), cy);
    } else {
      say.onNearMiss(state);
      beginRestart(state, 'goalkick', defending, goalX + (goalX === PITCH.x ? 46 : -46), CENTER.y);
    }
  }
}

// Advance the whole match by dt seconds. inputs: { blue, red } human intents
// or null for AI-controlled teams.
export function stepMatch(state, dt, inputs) {
  state.time += dt;
  state.dt = dt;
  const humanTeams = new Set();
  if (inputs.blue) humanTeams.add('blue');
  if (inputs.red) humanTeams.add('red');
  for (const team of humanTeams) updateControlled(state, team);

  switch (state.phase) {
    case 'kickoff': {
      state.phaseT += dt;
      computeAiIntents(state, dt, humanTeams);
      stepPlayers(state, dt);
      if (state.phaseT === dt) { showBanner(state.fx, 'KICK OFF', state.half === 1 ? 'Dawn FC vs Crimson United' : 'Second half', 1.5, 'info'); say.onKickoff(state); playWhistle(1); }
      if (state.phaseT >= 1.6) {
        const nine = state.ball.owner;
        state.phase = 'play';
        if (nine) executePass(state, nine, { x: -attackDir(state, nine.team), y: 0.3 });
      }
      break;
    }
    case 'play': {
      state.clock += dt;
      computeAiIntents(state, dt, humanTeams);
      if (inputs.blue) applyHumanIntent(state, 'blue', inputs.blue, dt);
      if (inputs.red) applyHumanIntent(state, 'red', inputs.red, dt);
      stepPlayers(state, dt);
      if (state.pendingFoul) {
        const fouler = state.pendingFoul;
        state.pendingFoul = null;
        say.onFoul(state, fouler);
        beginRestart(state, 'freekick', other(fouler.team), clamp(state.ball.x, PITCH.x + 30, PITCH.x + PITCH.w - 30), clamp(state.ball.y, PITCH.y + 30, PITCH.y + PITCH.h - 30));
        break;
      }
      resolveGoalkeeperSaves(state);
      if (state.gkHold) {
        state.gkHold.t -= dt;
        if (state.gkHold.t <= 0) {
          const gk = state.gkHold.gk;
          state.gkHold = null;
          if (state.ball.owner === gk) executePass(state, gk, { x: attackDir(state, gk.team), y: 0 });
        }
      }
      const event = stepBall(state, dt);
      if (event) handleBallEvent(state, event);
      if (state.phase === 'play') {
        if (state.half === 1 && state.clock >= state.length / 2) {
          state.phase = 'halftime'; state.phaseT = 0;
          showBanner(state.fx, 'HALF TIME', `DAWN ${state.score[0]}–${state.score[1]} CRIMSON`, 2.4, 'info');
          say.onHalftime(state); playWhistle(2);
        } else if (state.clock >= state.length) {
          state.phase = 'fulltime'; state.phaseT = 0;
          const [bs, rs] = state.score;
          const sub = bs === rs ? `Draw ${bs}–${rs}` : `🏆 ${bs > rs ? 'Dawn FC' : 'Crimson United'} win ${Math.max(bs, rs)}–${Math.min(bs, rs)}!`;
          showBanner(state.fx, 'FULL TIME', sub, 999, 'fulltime');
          say.onFulltime(state); playWhistle(3);
          burstConfetti(state.fx, state.rng, CENTER.x, CENTER.y - 60, 220);
          exciteCrowd(state.fx, 0.9);
        }
      }
      break;
    }
    case 'goal': {
      state.phaseT += dt;
      // Let the ball settle into the net.
      const b = state.ball;
      b.vx *= Math.max(0, 1 - 4 * dt); b.vy *= Math.max(0, 1 - 4 * dt);
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.x = clamp(b.x, PITCH.x - GOAL.depth + BALL_R, PITCH.x + PITCH.w + GOAL.depth - BALL_R);
      computeAiIntents(state, dt, humanTeams);
      stepPlayers(state, dt);
      if (state.phaseT >= 2.6) {
        resetKickoff(state, other(state.lastScorer ?? 'blue'));
      }
      break;
    }
    case 'restart': {
      state.clock += dt;
      state.phaseT += dt;
      computeAiIntents(state, dt, humanTeams);
      stepPlayers(state, dt);
      if (state.phaseT >= 1.1) executeRestart(state);
      break;
    }
    case 'halftime': {
      state.phaseT += dt;
      if (state.phaseT >= 2.4) {
        state.half = 2;
        resetKickoff(state, state.kickoffTeam === 'blue' ? 'red' : 'blue');
      }
      break;
    }
    case 'fulltime': {
      state.phaseT += dt;
      break;
    }
  }

  stepEffects(state.fx, dt);
  setCrowdExcitement(state.fx.crowdExcite);
}
