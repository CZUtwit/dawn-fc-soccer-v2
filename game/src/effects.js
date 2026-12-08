// Visual effects state: goal confetti, net ripple, crowd excitement and the
// big centre banners (KICK OFF / GOAL! / FULL TIME ...).

import { clamp } from './rng.js';

export function createEffects() {
  return {
    confetti: [],
    netRipple: { side: null, t: 0 },   // side: 'left' | 'right' goal that ripples
    crowdExcite: 0,                     // 0 calm .. 1 erupting
    banner: null,                       // { title, sub, t, dur, kind }
    shake: 0,
  };
}

const CONFETTI_COLORS = ['#2563eb', '#93c5fd', '#facc15', '#f8fafc', '#dc2626', '#4ade80'];

export function burstConfetti(fx, rng, x, y, count = 170) {
  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2;
    const speed = 60 + rng() * 320;
    fx.confetti.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 190,
      rot: rng() * Math.PI,
      vr: (rng() - 0.5) * 14,
      w: 5 + rng() * 6,
      h: 3 + rng() * 4,
      color: CONFETTI_COLORS[Math.floor(rng() * CONFETTI_COLORS.length)],
      life: 2.2 + rng() * 1.6,
    });
  }
}

export function rippleNet(fx, side) {
  fx.netRipple = { side, t: 1 };
}

export function showBanner(fx, title, sub, dur = 2.2, kind = 'info') {
  fx.banner = { title, sub, t: 0, dur, kind };
}

export function exciteCrowd(fx, amount) {
  fx.crowdExcite = clamp(fx.crowdExcite + amount, 0, 1);
}

export function stepEffects(fx, dt) {
  fx.crowdExcite = Math.max(0, fx.crowdExcite - dt * 0.22);
  fx.shake = Math.max(0, fx.shake - dt * 2.4);
  if (fx.netRipple.t > 0) fx.netRipple.t = Math.max(0, fx.netRipple.t - dt * 1.4);
  if (fx.banner) {
    fx.banner.t += dt;
    if (fx.banner.t >= fx.banner.dur) fx.banner = null;
  }
  for (const c of fx.confetti) {
    c.life -= dt;
    c.vy += 300 * dt;
    c.vx *= 1 - 0.7 * dt;
    c.vy *= 1 - 0.35 * dt;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.rot += c.vr * dt;
  }
  fx.confetti = fx.confetti.filter((c) => c.life > 0 && c.y < 730);
}
