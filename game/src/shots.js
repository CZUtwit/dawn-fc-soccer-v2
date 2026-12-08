// Demo staging for screenshots: each scene arranges a real match moment with
// the game's own state (positions, ball flight, effects, commentary) and
// freezes it, so screenshots are true renders of the game's code.
//   ?demo=kickoff | attack | goal | fulltime   frozen scenes
//   ?demo=autoplay                             AI vs AI fast-forward (checks)

import { CENTER } from './config.js';
import { anchorOf, resetKickoff } from './world.js';
import { burstConfetti, rippleNet, showBanner, stepEffects } from './effects.js';
import * as say from './commentary.js';

function place(state, team, num, x, y, face = null) {
  const p = state.players.find((q) => q.team === team && q.num === num);
  p.x = x; p.y = y;
  if (face !== null) p.face = face;
  return p;
}

function placeAllAtAnchors(state) {
  for (const p of state.players) {
    const a = anchorOf(state, p);
    p.x = a.x; p.y = a.y;
  }
}

function prefillTrail(state) {
  const b = state.ball;
  b.trail = [];
  for (let i = 10; i >= 1; i--) {
    b.trail.push({ x: b.x - b.vx * 0.016 * i, y: b.y - b.vy * 0.016 * i, z: Math.max(0, b.z - i * 1.6) });
  }
}

function stageKickoff(state) {
  resetKickoff(state, 'blue');
  state.clock = 0;
  state.time = 0.6;
  showBanner(state.fx, 'KICK OFF', 'Dawn FC vs Crimson United', 1.5, 'info');
  state.fx.banner.t = 0.5;
  say.onKickoff(state);
  state.controlled.blue = state.ball.owner;
}

function stageAttack(state) {
  state.half = 1;
  state.score = [1, 0];
  state.clock = 38;
  state.time = 41.2;
  state.phase = 'play';
  placeAllAtAnchors(state);

  const nine = place(state, 'blue', 9, 898, 352, 0);
  nine.stamina = 0.42;
  place(state, 'blue', 11, 806, 292, 0.2);
  place(state, 'blue', 10, 852, 468, -0.2);
  place(state, 'blue', 8, 688, 348, 0.1);
  const gk = place(state, 'red', 1, 1152, 334, Math.PI);
  gk.state = 'dive'; gk.stateT = 0.3; gk.diveX = -190; gk.diveY = -40;
  const beaten = place(state, 'red', 4, 870, 400, 0.4);
  beaten.state = 'down'; beaten.stateT = 0.5;
  place(state, 'red', 5, 985, 452, Math.PI);
  place(state, 'red', 8, 760, 420, 2.8);
  place(state, 'red', 10, 716, 292, 3.0);
  place(state, 'red', 9, 560, 332, 3.1);
  place(state, 'red', 11, 582, 442, -3.0);

  const b = state.ball;
  b.x = 1052; b.y = 340; b.z = 20; b.vx = 640; b.vy = -48; b.vz = 80;
  b.owner = null; b.loose = true; b.lastTouch = 'blue'; b.shotBy = nine;
  prefillTrail(state);

  say.say(state, '蓝队中场断球，快速反击！');
  state.clock = 41;
  say.say(state, '蓝队9号禁区前沿起脚——门将飞身扑救！');
  state.stats.shots = [3, 1];
  state.stats.saves = [1, 1];
  state.fx.crowdExcite = 0.55;
  state.controlled.blue = nine;
}

function stageGoal(state) {
  state.half = 2;
  resetKickoff(state, 'red');
  state.score = [2, 1];
  state.clock = 70;
  state.time = 72.4;
  state.phase = 'goal';
  placeAllAtAnchors(state);

  const nine = place(state, 'blue', 9, 205, 336, -Math.PI / 2);
  place(state, 'blue', 11, 248, 312, 2.6);
  place(state, 'blue', 10, 302, 412, 2.9);
  place(state, 'blue', 8, 420, 330, 3.0);
  const gk = place(state, 'red', 1, 130, 398, 0.4);
  gk.state = 'down'; gk.stateT = 0.5;
  place(state, 'red', 4, 270, 262, 2.8);
  place(state, 'red', 5, 252, 452, -2.8);

  const b = state.ball;
  b.x = 94; b.y = 350; b.z = 3; b.vx = -30; b.vy = 4; b.vz = 0;
  b.owner = null; b.loose = true; b.lastTouch = 'blue'; b.shotBy = nine;
  b.trail = [];

  burstConfetti(state.fx, state.rng, 152, 355, 190);
  for (let i = 0; i < 30; i++) stepEffects(state.fx, 1 / 60);
  rippleNet(state.fx, 'left');
  state.fx.netRipple.t = 0.85;
  showBanner(state.fx, 'GOAL!', 'No.9 scores · DAWN 2–1 CRIMSON', 2.6, 'goal');
  state.fx.banner.t = 0.45;
  state.fx.crowdExcite = 1;

  say.say(state, '蓝队边路传中，禁区里一片混战！');
  state.clock = 72;
  say.say(state, '球进了！！蓝队9号破门，2比1反超！');
  state.stats.shots = [6, 4];
  state.stats.saves = [2, 3];
  state.controlled.blue = nine;
}

function stageFulltime(state) {
  state.half = 2;
  resetKickoff(state, 'blue');
  state.score = [3, 2];
  state.clock = state.length;
  state.time = 95.0;
  state.phase = 'fulltime';
  placeAllAtAnchors(state);
  for (const p of state.players) {
    p.x += (state.rng() - 0.5) * 70;
    p.y += (state.rng() - 0.5) * 60;
  }
  place(state, 'blue', 9, 515, 478, 0.6);
  place(state, 'blue', 11, 705, 498, -0.4);
  const b = state.ball;
  b.x = 640; b.y = 502; b.z = 0; b.vx = 0; b.vy = 0; b.owner = null; b.trail = [];

  burstConfetti(state.fx, state.rng, CENTER.x, 290, 220);
  for (let i = 0; i < 52; i++) stepEffects(state.fx, 1 / 60);
  showBanner(state.fx, 'FULL TIME', '🏆 Dawn FC win 3–2!', 999, 'fulltime');
  state.fx.banner.t = 0.8;
  state.fx.crowdExcite = 0.85;
  say.onFulltime(state);
  state.stats.shots = [8, 6];
  state.stats.saves = [3, 4];
  state.stats.tackles = [5, 4];
  state.controlled.blue = state.players.find((p) => p.team === 'blue' && p.num === 9);
}

const SCENES = { kickoff: stageKickoff, attack: stageAttack, goal: stageGoal, fulltime: stageFulltime };

// Stage a frozen screenshot scene. Returns true when the scene exists.
export function stageScene(state, name) {
  const fn = SCENES[name];
  if (!fn) return false;
  fn(state);
  state.frozen = true;
  return true;
}
