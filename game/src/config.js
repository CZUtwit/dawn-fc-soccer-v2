// Shared constants: canvas, pitch geometry, teams, difficulty tuning.

export const VIEW = { w: 1280, h: 720 };

// The pitch rectangle inside the canvas. Margins hold the crowd stand (top),
// advertising boards, and the commentary ticker (bottom).
export const PITCH = { x: 110, y: 128, w: 1060, h: 500 };
export const CENTER = { x: PITCH.x + PITCH.w / 2, y: PITCH.y + PITCH.h / 2 };
export const GOAL = { mouth: 112, depth: 26, barZ: 26 };

export const TEAMS = {
  blue: { id: 'blue', name: 'DAWN FC', short: 'DAWN', kit: '#2563eb', trim: '#93c5fd', shorts: '#1e3a8a', gkKit: '#facc15' },
  red: { id: 'red', name: 'CRIMSON UTD', short: 'CRIMSON', kit: '#dc2626', trim: '#fca5a5', shorts: '#7f1d1d', gkKit: '#f97316' },
};

// Formation anchors in "attacking frame" fractions: x runs from a team's own
// goal (0) toward the goal it attacks (1); y runs top (0) to bottom (1).
export const FORMATION = [
  { role: 'GK', num: 1, fx: 0.035, fy: 0.50 },
  { role: 'DF', num: 4, fx: 0.20, fy: 0.27 },
  { role: 'DF', num: 5, fx: 0.20, fy: 0.73 },
  { role: 'MF', num: 8, fx: 0.40, fy: 0.35 },
  { role: 'MF', num: 10, fx: 0.40, fy: 0.65 },
  { role: 'FW', num: 9, fx: 0.58, fy: 0.30 },
  { role: 'FW', num: 11, fx: 0.58, fy: 0.70 },
];

export const PLAYER_R = 11;
export const BALL_R = 7;

export const SPEEDS = {
  walk: 152,        // px/s base player speed
  sprint: 222,      // px/s while sprinting with stamina to spend
  gk: 168,          // goalkeeper shuffle speed
  tackleLunge: 330, // sliding tackle burst speed
  pass: 345,        // lead-pass ball speed
  shotMin: 540,     // shot speed at zero charge
  shotMax: 800,     // shot speed at full charge
  ballFriction: 150, // px/s^2 rolling deceleration
};

export const DIFFICULTIES = {
  Amateur: { aiSpeed: 0.80, react: 0.38, gkReach: 34, tackle: 0.34, shotErr: 0.17, press: 0.75 },
  Pro:     { aiSpeed: 0.94, react: 0.22, gkReach: 45, tackle: 0.50, shotErr: 0.10, press: 1.0 },
  Legend:  { aiSpeed: 1.06, react: 0.12, gkReach: 56, tackle: 0.63, shotErr: 0.055, press: 1.18 },
};
export const DIFF_ORDER = ['Amateur', 'Pro', 'Legend'];

// Tactics shift a team's shape and how high it presses.
export const TACTICS = {
  DEFEND:  { shift: -0.055, pressLine: 0.42, label: 'DEFEND' },
  BALANCED:{ shift: 0,      pressLine: 0.58, label: 'BALANCED' },
  ATTACK:  { shift: 0.06,   pressLine: 0.78, label: 'ATTACK' },
};
export const TACTIC_ORDER = ['BALANCED', 'ATTACK', 'DEFEND'];

export const MATCH_LENGTHS = [60, 90, 120];
