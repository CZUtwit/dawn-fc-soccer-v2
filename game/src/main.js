// Boot and game loop: builds the match, wires input and toolbar buttons,
// steps the simulation at a fixed 60 Hz, and renders every frame.

import { DIFF_ORDER, MATCH_LENGTHS } from './config.js';
import { makeRng } from './rng.js';
import { createMatch } from './world.js';
import { stepMatch } from './match.js';
import { render } from './render.js';
import { installInput, readPlayer1, readPlayer2 } from './input.js';
import { stageScene } from './shots.js';
import { unlockAudio, setSoundEnabled, playClick } from './audio.js';

const params = new URLSearchParams(location.search);
const demo = params.get('demo');
const seed = Number(params.get('seed') ?? 7);

const settings = {
  difficulty: params.get('diff') ?? 'Pro',
  length: Number(params.get('length') ?? 90),
  twoPlayer: params.get('2p') === '1',
  sound: true,
};

let state = null;
function newMatch() {
  state = createMatch({ length: settings.length, difficulty: settings.difficulty, twoPlayer: settings.twoPlayer, seed });
  state.rng = makeRng(seed);
  state.paused = false;
  window.__game = state;
  return state;
}
newMatch();

const autoplay = demo === 'autoplay';
if (demo && !autoplay) {
  document.body.classList.add('demo');
  stageScene(state, demo);
}
if (autoplay) {
  document.body.classList.add('demo');
  // Fast-forward on timers, not rAF: headless runs may starve animation
  // frames, but timers always advance. Steps in chunks until fulltime.
  const tick = () => {
    for (let i = 0; i < 600 && state.phase !== 'fulltime'; i++) {
      stepMatch(state, 1 / 60, { blue: null, red: null });
    }
    if (state.phase === 'fulltime') {
      window.__demoResult = {
        finished: true, score: [...state.score], clock: state.clock,
        stats: state.stats,
      };
      document.title = 'DEMO DONE';
    } else {
      setTimeout(tick, 0);
    }
  };
  setTimeout(tick, 0);
}

installInput(unlockAudio);

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const btnPause = document.getElementById('btn-pause');
const btnRestart = document.getElementById('btn-restart');
const btnSound = document.getElementById('btn-sound');
const btnDiff = document.getElementById('btn-diff');
const btnLength = document.getElementById('btn-length');
const btn2p = document.getElementById('btn-2p');

function refreshButtons() {
  btnPause.textContent = state.paused ? 'Resume' : 'Pause';
  btnSound.classList.toggle('on', settings.sound);
  btnDiff.textContent = settings.difficulty;
  btnLength.textContent = `${settings.length}s`;
  btn2p.textContent = settings.twoPlayer ? '2P: on' : '2P: off';
  btn2p.classList.toggle('on', settings.twoPlayer);
}
btnPause.addEventListener('click', () => { state.paused = !state.paused; playClick(); refreshButtons(); });
btnRestart.addEventListener('click', () => { newMatch(); playClick(); refreshButtons(); });
btnSound.addEventListener('click', () => { settings.sound = !settings.sound; setSoundEnabled(settings.sound); refreshButtons(); });
btnDiff.addEventListener('click', () => {
  settings.difficulty = DIFF_ORDER[(DIFF_ORDER.indexOf(settings.difficulty) + 1) % DIFF_ORDER.length];
  state.difficulty = settings.difficulty;
  playClick(); refreshButtons();
});
btnLength.addEventListener('click', () => {
  settings.length = MATCH_LENGTHS[(MATCH_LENGTHS.indexOf(settings.length) + 1) % MATCH_LENGTHS.length];
  newMatch(); playClick(); refreshButtons();
});
btn2p.addEventListener('click', () => {
  settings.twoPlayer = !settings.twoPlayer;
  state.twoPlayer = settings.twoPlayer;
  playClick(); refreshButtons();
});
refreshButtons();

const DT = 1 / 60;
let last = performance.now();
let accumulator = 0;
let autoplaySteps = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = Math.min(0.1, (now - last) / 1000);
  last = now;

  if (state.frozen) { render(ctx, state); return; }

  if (autoplay) {
    // AI vs AI fast-forward: large chunks per frame until the final whistle,
    // then publish the result for automated checks. Big chunks keep
    // completion independent of the rAF cadence in headless runs.
    for (let i = 0; i < 240 && state.phase !== 'fulltime' && autoplaySteps < 60 * 400; i++) {
      stepMatch(state, DT, { blue: null, red: null });
      autoplaySteps++;
    }
    if (state.phase === 'fulltime' && !window.__demoResult) {
      window.__demoResult = {
        finished: true, score: [...state.score], clock: state.clock,
        stats: state.stats, steps: autoplaySteps,
      };
      document.title = 'DEMO DONE';
    }
    render(ctx, state);
    return;
  }

  accumulator += elapsed;
  while (accumulator >= DT) {
    accumulator -= DT;
    const p1 = readPlayer1(settings.twoPlayer);
    if (p1.pause) { state.paused = !state.paused; refreshButtons(); }
    if (p1.restart) { newMatch(); refreshButtons(); break; }
    if (!state.paused) {
      for (const p of state.players) {
        p.isHuman = (p.team === 'blue' && state.controlled.blue === p)
          || (settings.twoPlayer && p.team === 'red' && state.controlled.red === p);
      }
      stepMatch(state, DT, { blue: p1, red: settings.twoPlayer ? readPlayer2() : null });
    }
  }
  render(ctx, state);
}
requestAnimationFrame(frame);
