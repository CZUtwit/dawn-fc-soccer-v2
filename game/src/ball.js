// Ball physics: rolling friction, airborne shots that rise and drop, post and
// crossbar bounces, goal detection and out-of-bounds calls. Events are
// returned for the match loop to announce.

import { PITCH, CENTER, GOAL, BALL_R, SPEEDS } from './config.js';
import { dist } from './rng.js';

const GRAVITY = 340; // px/s^2 on the ball's height (z)

export function launchBall(state, from, tx, ty, speed, rise = 0) {
  const b = state.ball;
  const d = Math.max(1, dist(from.x, from.y, tx, ty));
  b.vx = ((tx - from.x) / d) * speed;
  b.vy = ((ty - from.y) / d) * speed;
  b.vz = rise;
  b.z = Math.max(b.z, 1);
  b.owner = null;
  b.loose = true;
  b.lastTouch = from.team ?? b.lastTouch;
}

// Advance the ball one step. Returns an event string or null:
// 'goal-left' | 'goal-right' | 'post' | 'bar' | 'out-side' | 'out-end'
export function stepBall(state, dt) {
  const b = state.ball;
  if (b.owner) return null; // carried by its owner; players.js places it

  b.trail.push({ x: b.x, y: b.y, z: b.z });
  if (b.trail.length > 12) b.trail.shift();

  // Height: shots rise, then gravity brings them down; bounce on landing.
  if (b.z > 0 || b.vz > 0) {
    b.vz -= GRAVITY * dt;
    b.z += b.vz * dt;
    if (b.z <= 0) { b.z = 0; b.vz = Math.abs(b.vz) > 60 ? -b.vz * 0.35 : 0; }
  }

  // Rolling friction only bites while the ball is on the ground.
  const speed = Math.hypot(b.vx, b.vy);
  if (speed > 0 && b.z === 0) {
    const slowed = Math.max(0, speed - SPEEDS.ballFriction * dt);
    b.vx *= slowed / speed;
    b.vy *= slowed / speed;
  }
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.spin += speed * dt * 0.06;

  const mouthTop = CENTER.y - GOAL.mouth / 2;
  const mouthBottom = CENTER.y + GOAL.mouth / 2;

  // Goal posts: small round obstacles at both mouth corners.
  for (const gx of [PITCH.x, PITCH.x + PITCH.w]) {
    for (const gy of [mouthTop, mouthBottom]) {
      if (dist(b.x, b.y, gx, gy) < BALL_R + 4 && b.z < GOAL.barZ) {
        const nx = b.x - gx, ny = b.y - gy;
        const nl = Math.max(1, Math.hypot(nx, ny));
        const dot = (b.vx * nx + b.vy * ny) / nl;
        b.vx -= 2 * dot * (nx / nl) * 0.8;
        b.vy -= 2 * dot * (ny / nl) * 0.8;
        b.x = gx + (nx / nl) * (BALL_R + 5);
        b.y = gy + (ny / nl) * (BALL_R + 5);
        return 'post';
      }
    }
  }

  // Crossing a goal line: goal, crossbar, or out of play.
  for (const side of ['left', 'right']) {
    const lineX = side === 'left' ? PITCH.x : PITCH.x + PITCH.w;
    const crossed = side === 'left' ? b.x < lineX - BALL_R * 0.4 : b.x > lineX + BALL_R * 0.4;
    if (!crossed) continue;
    const inMouth = b.y > mouthTop && b.y < mouthBottom;
    if (inMouth && b.z < GOAL.barZ - 4) return side === 'left' ? 'goal-left' : 'goal-right';
    if (inMouth && b.z < GOAL.barZ + 5 && b.vz < 40) {
      // Clipped the crossbar: drop back into play.
      b.vx = -b.vx * 0.3;
      b.vz = -60;
      b.x = lineX + (side === 'left' ? BALL_R + 2 : -BALL_R - 2);
      return 'bar';
    }
    return 'out-end';
  }

  // Side lines.
  if (b.y < PITCH.y - BALL_R * 0.4 || b.y > PITCH.y + PITCH.h + BALL_R * 0.4) return 'out-side';

  // Keep a scored ball inside the net visually once it crosses.
  return null;
}

// Which team is credited when the ball enters the goal on `side`.
export function scoringTeam(state, side) {
  // The left goal belongs to the team whose own goal is on the left.
  const leftOwner = state.half === 1 ? 'blue' : 'red';
  return side === 'left' ? (leftOwner === 'blue' ? 'red' : 'blue') : leftOwner;
}
