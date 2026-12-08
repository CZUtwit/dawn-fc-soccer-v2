// Rendering: crowd stand, ad boards, striped pitch, netted goals, players in
// readable kits, the ball with trail and shadow, confetti, and the broadcast
// HUD (scoreboard bug, clock, tactics pill, commentary ticker, banners).

import { VIEW, PITCH, CENTER, GOAL, TEAMS, BALL_R } from './config.js';
import { clamp } from './rng.js';
import { formatClock } from './commentary.js';

// Pre-built crowd: two tiers of dots with individual bounce phases.
const crowd = [];
{
  let seed = 99;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const palette = ['#cbd5e1', '#94a3b8', '#fca5a5', '#93c5fd', '#fde68a', '#a7f3d0', '#e2e8f0', '#fda4af'];
  for (let row = 0; row < 7; row++) {
    for (let x = 14; x < VIEW.w - 8; x += 13) {
      crowd.push({
        x: x + rand() * 5, y: 14 + row * 11 + rand() * 3, r: 2.6 + rand() * 1.4,
        color: palette[Math.floor(rand() * palette.length)], phase: rand() * Math.PI * 2,
      });
    }
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCrowd(ctx, state) {
  ctx.fillStyle = '#101f16';
  ctx.fillRect(0, 0, VIEW.w, 98);
  ctx.fillStyle = '#0a1710';
  ctx.fillRect(0, 48, VIEW.w, 4);
  const excite = state.fx.crowdExcite;
  for (const d of crowd) {
    const bounce = excite > 0.04
      ? -excite * (2 + 3.2 * Math.abs(Math.sin(state.time * 6 + d.phase)))
      : Math.sin(state.time * 1.4 + d.phase) * 0.6;
    ctx.fillStyle = d.color;
    ctx.globalAlpha = 0.55 + excite * 0.45;
    ctx.beginPath();
    ctx.arc(d.x, d.y + bounce, d.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Mute the stand behind the scoreboard so the HUD stays readable.
  ctx.fillStyle = 'rgba(5,16,10,0.38)';
  ctx.fillRect(0, 0, VIEW.w, 98);
}

const BOARDS = [
  ['DAWN FC', '#1e3a8a', '#dbeafe'], ['MAKE.FUN', '#f8fafc', '#0f172a'],
  ['CRIMSON UNITED', '#7f1d1d', '#fee2e2'], ['FAIR PLAY', '#14532d', '#dcfce7'],
  ['7-A-SIDE', '#713f12', '#fef3c7'],
];

function drawBoards(ctx) {
  const segW = 220;
  for (const y of [100, 632]) {
    for (let i = 0; i < 5; i++) {
      const [text, bg, fg] = BOARDS[i % BOARDS.length];
      const x = 90 + i * segW;
      ctx.fillStyle = bg;
      ctx.fillRect(x, y, segW - 4, 22);
      ctx.fillStyle = fg;
      ctx.font = 'bold 13px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(text, x + segW / 2 - 2, y + 16);
    }
  }
}

function drawPitch(ctx) {
  const { x, y, w, h } = PITCH;
  const bands = 10;
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1e7d3c' : '#196c33';
    ctx.fillRect(x + (w / bands) * i, y, w / bands, h);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(x, y, w, h);
  ctx.beginPath(); ctx.moveTo(CENTER.x, y); ctx.lineTo(CENTER.x, y + h); ctx.stroke();
  ctx.beginPath(); ctx.arc(CENTER.x, CENTER.y, 62, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath(); ctx.arc(CENTER.x, CENTER.y, 3.5, 0, Math.PI * 2); ctx.fill();

  for (const side of [0, 1]) {
    const gx = side === 0 ? x : x + w;
    const dir = side === 0 ? 1 : -1;
    // Penalty box and six-yard box.
    ctx.strokeRect(side === 0 ? gx : gx - 150, CENTER.y - 120, 150, 240);
    ctx.strokeRect(side === 0 ? gx : gx - 56, CENTER.y - 65, 56, 130);
    // Penalty spot and arc.
    ctx.beginPath(); ctx.arc(gx + dir * 100, CENTER.y, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.arc(gx + dir * 100, CENTER.y, 62, side === 0 ? -0.93 : Math.PI - 0.93, side === 0 ? 0.93 : Math.PI + 0.93);
    ctx.stroke();
  }
  // Corner arcs.
  for (const [cx, cy, a0] of [[x, y, 0], [x + w, y, Math.PI / 2], [x + w, y + h, Math.PI], [x, y + h, Math.PI * 1.5]]) {
    ctx.beginPath(); ctx.arc(cx, cy, 12, a0, a0 + Math.PI / 2); ctx.stroke();
  }
}

function drawGoal(ctx, state, side) {
  const lineX = side === 'left' ? PITCH.x : PITCH.x + PITCH.w;
  const out = side === 'left' ? -1 : 1;
  const top = CENTER.y - GOAL.mouth / 2;
  const bottom = CENTER.y + GOAL.mouth / 2;
  const ripple = state.fx.netRipple.side === side ? state.fx.netRipple.t : 0;
  const bulgeAt = (yy) => {
    if (!ripple) return 0;
    const d = (yy - state.ball.y) / 46;
    return ripple * 13 * Math.exp(-d * d) * Math.sin(Math.min(1, ripple) * Math.PI * 0.5 + 0.4);
  };
  // Net body: front edge on the line, back edge bulging when rippled.
  ctx.beginPath();
  ctx.moveTo(lineX, top);
  ctx.lineTo(lineX + out * (GOAL.depth + bulgeAt(top)), top);
  for (let yy = top; yy <= bottom; yy += 8) ctx.lineTo(lineX + out * (GOAL.depth + bulgeAt(yy)), yy);
  ctx.lineTo(lineX, bottom);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 1;
  for (let yy = top + 7; yy < bottom; yy += 7) {
    ctx.beginPath(); ctx.moveTo(lineX, yy); ctx.lineTo(lineX + out * (GOAL.depth + bulgeAt(yy)), yy); ctx.stroke();
  }
  for (let d = 7; d < GOAL.depth; d += 7) {
    ctx.beginPath(); ctx.moveTo(lineX + out * d, top); ctx.lineTo(lineX + out * d, bottom); ctx.stroke();
  }
  // Posts.
  ctx.fillStyle = '#f8fafc';
  for (const py of [top, bottom]) {
    ctx.beginPath(); ctx.arc(lineX, py, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.stroke();
  }
}

function drawPlayer(ctx, state, p) {
  const team = TEAMS[p.team];
  const kit = p.role === 'GK' ? team.gkKit : team.kit;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(p.x + 2, p.y + 7, 11, 4.5, 0, 0, Math.PI * 2); ctx.fill();

  ctx.save();
  ctx.translate(p.x, p.y);
  if (p.state === 'dive' || p.state === 'slide') {
    // Stretched-out body along the lunge direction.
    ctx.rotate(p.face);
    ctx.fillStyle = kit;
    roundRect(ctx, -8, -6.5, p.state === 'dive' ? 34 : 28, 13, 6);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath(); ctx.arc(p.state === 'dive' ? 28 : 22, 0, 4, 0, Math.PI * 2); ctx.fill(); // gloves / boot
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 10px Arial'; ctx.textAlign = 'center';
    ctx.fillText(String(p.num), 4, 3.5);
  } else if (p.state === 'down') {
    ctx.rotate(p.face);
    ctx.fillStyle = kit;
    ctx.beginPath(); ctx.ellipse(0, 0, 13.5, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = 'bold 9px Arial'; ctx.textAlign = 'center';
    ctx.fillText(String(p.num), 0, 3);
  } else {
    // Kit disc with trim ring, shorts band and shirt number.
    ctx.fillStyle = kit;
    ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = team.shorts;
    ctx.fillRect(-11, 5, 22, 7);
    ctx.fillStyle = team.trim;
    ctx.fillRect(-11, -2, 22, 2.4);
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px Arial'; ctx.textAlign = 'center';
    ctx.fillText(String(p.num), 0, 4);
    // Facing tick.
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(Math.cos(p.face) * 13.5, Math.sin(p.face) * 13.5, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Controlled-player ring, stamina bar and shot-charge bar.
  const isControlled = state.controlled[p.team] === p && (p.team === 'blue' || state.twoPlayer);
  if (isControlled && p.state === 'play') {
    const pulse = 15.5 + Math.sin(state.time * 6) * 1.3;
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(p.x, p.y, pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(p.x - 5, p.y - 24); ctx.lineTo(p.x + 5, p.y - 24); ctx.lineTo(p.x, p.y - 17);
    ctx.closePath(); ctx.fill();
    // Stamina bar.
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(p.x - 17, p.y - 33, 34, 5);
    ctx.fillStyle = p.stamina > 0.5 ? '#4ade80' : p.stamina > 0.25 ? '#facc15' : '#f87171';
    ctx.fillRect(p.x - 16, p.y - 32, 32 * clamp(p.stamina, 0, 1), 3);
    if (p.charging) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(p.x - 17, p.y - 41, 34, 5);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(p.x - 16, p.y - 40, 32 * p.charge, 3);
    }
  }
}

function drawBall(ctx, state) {
  const b = state.ball;
  // Motion trail.
  b.trail.forEach((t, i) => {
    ctx.fillStyle = `rgba(255,255,255,${(i / b.trail.length) * 0.30})`;
    ctx.beginPath(); ctx.arc(t.x, t.y - t.z * 0.85, BALL_R * (0.4 + 0.5 * (i / b.trail.length)), 0, Math.PI * 2); ctx.fill();
  });
  // Ground shadow separates from the ball as the shot rises.
  ctx.fillStyle = `rgba(0,0,0,${0.30 - Math.min(0.18, b.z * 0.004)})`;
  ctx.beginPath(); ctx.ellipse(b.x + 2 + b.z * 0.3, b.y + 5, BALL_R, BALL_R * 0.45, 0, 0, Math.PI * 2); ctx.fill();
  const r = BALL_R * (1 + b.z * 0.008);
  const by = b.y - b.z * 0.85;
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath(); ctx.arc(b.x, by, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(15,23,42,0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#1e293b';
  for (let i = 0; i < 3; i++) {
    const a = b.spin + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(b.x + Math.cos(a) * r * 0.55, by + Math.sin(a) * r * 0.55, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawConfetti(ctx, state) {
  for (const c of state.fx.confetti) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.globalAlpha = clamp(c.life / 1.2, 0, 1);
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawScoreboard(ctx, state) {
  const x = 14, y = 10, w = 472, h = 56;
  ctx.fillStyle = 'rgba(5,16,10,0.90)';
  roundRect(ctx, x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  // Team chips.
  ctx.fillStyle = TEAMS.blue.kit;
  roundRect(ctx, x + 10, y + 12, 92, 32, 6); ctx.fill();
  ctx.fillStyle = TEAMS.red.kit;
  roundRect(ctx, x + 196, y + 12, 118, 32, 6); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 17px Arial'; ctx.textAlign = 'center';
  ctx.fillText('DAWN', x + 56, y + 34);
  ctx.fillText('CRIMSON', x + 255, y + 34);
  ctx.font = 'bold 30px Arial';
  ctx.fillText(`${state.score[0]}–${state.score[1]}`, x + 149, y + 39);
  // Clock + half.
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath(); ctx.moveTo(x + 330, y + 8); ctx.lineTo(x + 330, y + h - 8); ctx.stroke();
  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 24px Arial';
  ctx.fillText(state.phase === 'fulltime' ? formatClock(state.length) : formatClock(state.clock), x + 392, y + 30);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = 'bold 11px Arial';
  ctx.fillText(state.phase === 'fulltime' ? 'FULL TIME' : state.half === 1 ? '1ST HALF' : '2ND HALF', x + 392, y + 48);
  // Live dot.
  ctx.fillStyle = '#ef4444';
  ctx.beginPath(); ctx.arc(x + 446, y + 16, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fca5a5';
  ctx.font = 'bold 9px Arial';
  ctx.fillText('LIVE', x + 446, y + 30);

  // Tactics / difficulty pill, top centre.
  const pill = `TACTICS ${state.tactics.blue} · ${state.difficulty.toUpperCase()} · ${state.length}s${state.twoPlayer ? ' · 2P' : ''}`;
  ctx.font = 'bold 12px Arial';
  const pw = ctx.measureText(pill).width + 26;
  ctx.fillStyle = 'rgba(5,16,10,0.85)';
  roundRect(ctx, CENTER.x - pw / 2, 10, pw, 28, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.stroke();
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(pill, CENTER.x, 28);
}

function drawTicker(ctx, state) {
  const y0 = 660;
  ctx.fillStyle = 'rgba(5,16,10,0.94)';
  ctx.fillRect(0, y0, VIEW.w, VIEW.h - y0);
  ctx.fillStyle = '#f59e0b';
  roundRect(ctx, 12, y0 + 14, 64, 32, 6); ctx.fill();
  ctx.fillStyle = '#1c1005';
  ctx.font = 'bold 17px Arial'; ctx.textAlign = 'center';
  ctx.fillText('解说', 44, y0 + 37);
  const lines = state.commentary;
  const latest = lines[lines.length - 1];
  const prev = lines[lines.length - 2];
  ctx.textAlign = 'left';
  if (prev) {
    ctx.fillStyle = 'rgba(203,213,225,0.55)';
    ctx.font = '13px Arial';
    ctx.fillText(`${formatClock(prev.at)}  ${prev.text}`, 92, y0 + 20);
  }
  if (latest) {
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 15px Arial';
    ctx.fillText(formatClock(latest.at), 92, y0 + 44);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 20px Arial';
    ctx.fillText(latest.text, 148, y0 + 45);
  }
  ctx.fillStyle = 'rgba(203,213,225,0.6)';
  ctx.font = '11px Arial'; ctx.textAlign = 'right';
  ctx.fillText('WASD move · Space shoot (hold to charge) · J pass · K slide tackle · Shift sprint · T tactics · P pause', VIEW.w - 12, y0 + 20);
}

function drawBanner(ctx, state) {
  const b = state.fx.banner;
  if (!b) return;
  const inT = clamp(b.t / 0.28, 0, 1);
  const scale = 0.6 + 0.4 * (1 - Math.pow(1 - inT, 3)) + (inT >= 1 ? 0 : Math.sin(inT * Math.PI) * 0.06);
  const alpha = b.dur > 900 ? 1 : clamp((b.dur - b.t) / 0.3, 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(CENTER.x, 302);
  ctx.scale(scale, scale);
  if (b.kind === 'fulltime') {
    ctx.fillStyle = 'rgba(5,16,10,0.82)';
    roundRect(ctx, -330, -105, 660, 210, 16); ctx.fill();
    ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.font = 'bold 84px Arial';
  if (b.kind === 'goal') {
    ctx.shadowColor = 'rgba(245,158,11,0.9)';
    ctx.shadowBlur = 26;
    ctx.fillStyle = '#fbbf24';
  } else {
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#f8fafc';
  }
  ctx.fillText(b.title, 0, 10);
  ctx.shadowBlur = 0;
  ctx.font = 'bold 26px Arial';
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(b.sub, 0, 52);
  if (b.kind === 'fulltime') {
    ctx.font = '15px Arial';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`Shots ${state.stats.shots[0]}–${state.stats.shots[1]} · Saves ${state.stats.saves[0]}–${state.stats.saves[1]} · Tackles won ${state.stats.tackles[0]}–${state.stats.tackles[1]} · Press R to play again`, 0, 86);
  }
  ctx.restore();
}

export function render(ctx, state) {
  ctx.fillStyle = '#0b2417';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const shake = state.fx.shake;
  ctx.save();
  if (shake > 0.01) {
    ctx.translate(Math.sin(state.time * 71) * shake * 5, Math.cos(state.time * 83) * shake * 4);
  }
  drawCrowd(ctx, state);
  drawBoards(ctx);
  drawPitch(ctx);
  drawGoal(ctx, state, 'left');
  drawGoal(ctx, state, 'right');
  const sorted = [...state.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) drawPlayer(ctx, state, p);
  drawBall(ctx, state);
  drawConfetti(ctx, state);
  ctx.restore();

  drawScoreboard(ctx, state);
  drawTicker(ctx, state);
  drawBanner(ctx, state);

  if (state.paused) {
    ctx.fillStyle = 'rgba(3,10,6,0.55)';
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 54px Arial'; ctx.textAlign = 'center';
    ctx.fillText('PAUSED', CENTER.x, 340);
    ctx.font = '18px Arial';
    ctx.fillText('Press P to resume · R to restart', CENTER.x, 374);
  }
}
