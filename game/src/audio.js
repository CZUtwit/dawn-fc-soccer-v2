// WebAudio sound effects, all synthesized — no audio files. The context is
// created lazily on the first user gesture (browser autoplay policy).

let ctx = null;
let crowdGain = null;
let enabled = true;

export function setSoundEnabled(on) {
  enabled = on;
  if (crowdGain) crowdGain.gain.value = on ? 0.05 : 0;
}

export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  // Looping crowd bed: filtered noise whose level follows match excitement.
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf; src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = 480;
  crowdGain = ctx.createGain();
  crowdGain.gain.value = enabled ? 0.05 : 0;
  src.connect(filter).connect(crowdGain).connect(ctx.destination);
  src.start();
}

export function setCrowdExcitement(level) {
  if (!ctx || !crowdGain || !enabled) return;
  const target = 0.04 + level * 0.16;
  crowdGain.gain.setTargetAtTime(target, ctx.currentTime, 0.25);
}

function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
  if (!ctx || !enabled) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

function noiseBurst(dur, freq, gain = 0.15, delay = 0) {
  if (!ctx || !enabled) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass'; filter.frequency.value = freq;
  const g = ctx.createGain(); g.gain.value = gain;
  src.connect(filter).connect(g).connect(ctx.destination);
  src.start(t0);
}

export function playWhistle(times = 1) {
  for (let i = 0; i < times; i++) {
    tone(2350, 0.16, 'square', 0.05, 2250, i * 0.22);
    tone(2450, 0.16, 'square', 0.03, 2350, i * 0.22);
  }
}

export function playKick(power = 0.5) { noiseBurst(0.09, 240, 0.1 + power * 0.14); }
export function playTackle() { noiseBurst(0.12, 180, 0.16); }
export function playPost() { tone(1560, 0.35, 'triangle', 0.14, 1180); }
export function playSave() { noiseBurst(0.1, 300, 0.14); tone(420, 0.3, 'sine', 0.06, 260, 0.05); }
export function playGoal() {
  noiseBurst(1.4, 900, 0.22);
  tone(523, 0.18, 'triangle', 0.1); tone(659, 0.18, 'triangle', 0.1, null, 0.12);
  tone(784, 0.3, 'triangle', 0.12, null, 0.24); tone(1046, 0.5, 'triangle', 0.12, null, 0.38);
}
export function playClick() { tone(660, 0.05, 'square', 0.04); }
