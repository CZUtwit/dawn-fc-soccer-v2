// Keyboard input for one or two human players on the same keyboard.
// Held keys are tracked continuously; one-shot actions (pass, tackle,
// tactics, pause) are latched until the match loop consumes them.

const held = new Set();
const latched = { shootDown: false, shootUp: false, pass: false, tackle: false, tactics: false, pause: false, restart: false };
const latched2 = { shootDown: false, shootUp: false, pass: false, tackle: false };

function onKeyDown(e) {
  const k = e.key;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(k)) e.preventDefault();
  if (e.repeat) return;
  held.add(k.toLowerCase());
  held.add(k);
  if (k === ' ') latched.shootDown = true;
  if (k.toLowerCase() === 'j') latched.pass = true;
  if (k.toLowerCase() === 'k') latched.tackle = true;
  if (k.toLowerCase() === 't') latched.tactics = true;
  if (k.toLowerCase() === 'p') latched.pause = true;
  if (k.toLowerCase() === 'r') latched.restart = true;
  if (k === '.') latched2.shootDown = true;
  if (k === ',') latched2.pass = true;
  if (k === '/') latched2.tackle = true;
}

function onKeyUp(e) {
  held.delete(e.key.toLowerCase());
  held.delete(e.key);
  if (e.key === ' ') latched.shootUp = true;
  if (e.key === '.') latched2.shootUp = true;
}

export function installInput(onFirstGesture) {
  window.addEventListener('keydown', (e) => { onFirstGesture(); onKeyDown(e); });
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('pointerdown', onFirstGesture);
}

function axis(keys) {
  let x = 0, y = 0;
  if (keys.left.some((k) => held.has(k))) x -= 1;
  if (keys.right.some((k) => held.has(k))) x += 1;
  if (keys.up.some((k) => held.has(k))) y -= 1;
  if (keys.down.some((k) => held.has(k))) y += 1;
  const l = Math.hypot(x, y);
  return l > 0 ? { x: x / l, y: y / l } : { x: 0, y: 0 };
}

// Player 1: WASD or arrows (arrows only when 2P is off), Space/J/K/Shift.
export function readPlayer1(twoPlayer) {
  const move = axis({
    left: twoPlayer ? ['a'] : ['a', 'arrowleft'],
    right: twoPlayer ? ['d'] : ['d', 'arrowright'],
    up: twoPlayer ? ['w'] : ['w', 'arrowup'],
    down: twoPlayer ? ['s'] : ['s', 'arrowdown'],
  });
  const out = {
    move,
    sprint: held.has('shift') && !held.has('ShiftRight'),
    shootHeld: held.has(' '),
    shootDown: latched.shootDown, shootUp: latched.shootUp,
    pass: latched.pass, tackle: latched.tackle,
    tactics: latched.tactics, pause: latched.pause, restart: latched.restart,
  };
  latched.shootDown = latched.shootUp = latched.pass = latched.tackle = false;
  latched.tactics = latched.pause = latched.restart = false;
  return out;
}

// Player 2 (red team): arrows move, '.' shoot, ',' pass, '/' tackle,
// right Shift sprint.
export function readPlayer2() {
  const move = axis({
    left: ['arrowleft'], right: ['arrowright'], up: ['arrowup'], down: ['arrowdown'],
  });
  const out = {
    move,
    sprint: held.has('ShiftRight'),
    shootHeld: held.has('.'),
    shootDown: latched2.shootDown, shootUp: latched2.shootUp,
    pass: latched2.pass, tackle: latched2.tackle,
    tactics: false, pause: false, restart: false,
  };
  latched2.shootDown = latched2.shootUp = latched2.pass = latched2.tackle = false;
  return out;
}
