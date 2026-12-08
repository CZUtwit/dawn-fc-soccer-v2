// Match state: creation, formation anchors, kickoff resets and goal geometry.

import { PITCH, CENTER, GOAL, FORMATION, TACTICS } from './config.js';
import { clamp } from './rng.js';
import { createEffects } from './effects.js';

// Attacking direction: +1 means the team attacks the right-hand goal.
export function attackDir(state, team) {
  const base = team === 'blue' ? 1 : -1;
  return state.half === 1 ? base : -base;
}

export function ownGoalX(state, team) {
  return attackDir(state, team) > 0 ? PITCH.x : PITCH.x + PITCH.w;
}
export function targetGoalX(state, team) {
  return attackDir(state, team) > 0 ? PITCH.x + PITCH.w : PITCH.x;
}
export function goalMouthY() {
  return { top: CENTER.y - GOAL.mouth / 2, bottom: CENTER.y + GOAL.mouth / 2 };
}

// Where a player's formation anchor sits right now: the base anchor mirrored
// for the team's attacking direction, slid with the ball and the tactic.
export function anchorOf(state, p) {
  const dir = attackDir(state, p.team);
  const tactic = TACTICS[state.tactics[p.team]];
  let fx = p.fx + tactic.shift;
  // The whole shape slides toward the ball's third of the pitch.
  const ballFx = (state.ball.x - PITCH.x) / PITCH.w;
  const shapeFx = dir > 0 ? ballFx : 1 - ballFx;
  fx += (shapeFx - 0.5) * 0.30;
  fx = clamp(fx, 0.02, 0.97);
  const x = dir > 0 ? PITCH.x + fx * PITCH.w : PITCH.x + (1 - fx) * PITCH.w;
  const y = PITCH.y + p.fy * PITCH.h + (state.ball.y - CENTER.y) * 0.10;
  return { x, y: clamp(y, PITCH.y + 16, PITCH.y + PITCH.h - 16) };
}

function makePlayer(team, slot) {
  return {
    team, role: slot.role, num: slot.num, fx: slot.fx, fy: slot.fy,
    x: 0, y: 0, vx: 0, vy: 0, face: team === 'blue' ? 0 : Math.PI,
    stamina: 1, state: 'play', stateT: 0,
    diveX: 0, diveY: 0, kickCd: 0, charge: 0, charging: false,
    intent: { move: { x: 0, y: 0 }, sprint: false },
    thinkT: 0,
  };
}

export function createMatch(options = {}) {
  const state = {
    time: 0,
    clock: 0,
    half: 1,
    length: options.length ?? 90,
    difficulty: options.difficulty ?? 'Pro',
    twoPlayer: options.twoPlayer ?? false,
    score: [0, 0],
    phase: 'kickoff',
    phaseT: 0,
    kickoffTeam: 'blue',
    restart: null,
    tactics: { blue: 'BALANCED', red: 'BALANCED' },
    controlled: { blue: null, red: null },
    players: [],
    ball: { x: CENTER.x, y: CENTER.y, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTouch: null, trail: [], spin: 0, loose: true },
    commentary: [],
    fx: createEffects(),
    stats: { shots: [0, 0], saves: [0, 0], tackles: [0, 0] },
    frozen: false,
    seed: options.seed ?? 7,
    rng: null, // set by caller via makeRng
  };
  for (const team of ['blue', 'red']) {
    for (const slot of FORMATION) state.players.push(makePlayer(team, slot));
  }
  resetKickoff(state, 'blue');
  return state;
}

export function teamPlayers(state, team) {
  return state.players.filter((p) => p.team === team);
}
export function goalkeeper(state, team) {
  return state.players.find((p) => p.team === team && p.role === 'GK');
}

// Put everyone back into kickoff formation; `team` takes the kickoff.
export function resetKickoff(state, team) {
  state.kickoffTeam = team;
  state.phase = 'kickoff';
  state.phaseT = 0;
  state.ball.x = CENTER.x; state.ball.y = CENTER.y; state.ball.z = 0;
  state.ball.vx = 0; state.ball.vy = 0; state.ball.vz = 0;
  state.ball.owner = null; state.ball.loose = true; state.ball.trail = [];
  for (const p of state.players) {
    const a = anchorOf(state, p);
    p.x = a.x; p.y = a.y; p.vx = 0; p.vy = 0;
    p.state = 'play'; p.stateT = 0; p.charge = 0; p.charging = false;
    p.face = attackDir(state, p.team) > 0 ? 0 : Math.PI;
  }
  // The kicking-off team's No.9 stands over the ball, No.11 beside him.
  const dir = attackDir(state, team);
  const nine = state.players.find((p) => p.team === team && p.num === 9);
  const eleven = state.players.find((p) => p.team === team && p.num === 11);
  nine.x = CENTER.x - dir * 14; nine.y = CENTER.y - 6;
  eleven.x = CENTER.x - dir * 30; eleven.y = CENTER.y + 26;
  state.ball.owner = nine;
  state.ball.loose = false;
  state.ball.lastTouch = team;
}
