// Live commentary: short Chinese play-by-play lines pushed on match events.
// The ticker shows the newest line large and the previous one dimmed above it.

import { TEAMS } from './config.js';

export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function say(state, text) {
  state.commentary.push({ at: state.clock, text, born: state.time });
  if (state.commentary.length > 30) state.commentary.shift();
}

const teamName = (id) => (id === 'blue' ? '蓝队' : '红队');
const playerName = (p) => `${teamName(p.team)}${p.num}号`;

export function onKickoff(state) {
  say(state, state.half === 1 ? '比赛开始！蓝队率先开球。' : '下半场开始，双方交换场地！');
}
export function onShot(state, p) { say(state, `${playerName(p)}起脚打门！`); }
export function onSave(state, gk) { say(state, `神扑！${playerName(gk)}飞身把球挡出！`); }
export function onCatch(state, gk) { say(state, `${playerName(gk)}稳稳抱住皮球。`); }
export function onPost(state) { say(state, '哐！皮球击中门框，差之毫厘！'); }
export function onGoal(state, scorer) {
  const [b, r] = state.score;
  say(state, `球进了！！${playerName(scorer)}破门，比分 ${b} 比 ${r}！`);
}
export function onTackle(state, p) { say(state, `${playerName(p)}一记滑铲，干净利落断球！`); }
export function onFoul(state, p) { say(state, `${playerName(p)}犯规了，裁判判给对方任意球。`); }
export function onCorner(state, team) { say(state, `${teamName(team)}获得角球机会。`); }
export function onThrowIn(state, team) { say(state, `皮球出界，${teamName(team)}掷界外球。`); }
export function onGoalKick(state, team) { say(state, `${teamName(team)}开球门球。`); }
export function onHalftime(state) {
  const [b, r] = state.score;
  say(state, `半场结束，比分 ${b} 比 ${r}，双方稍作休整。`);
}
export function onFulltime(state) {
  const [b, r] = state.score;
  if (b === r) say(state, `终场哨响，双方 ${b} 比 ${r} 战平！`);
  else say(state, `终场哨响！${b > r ? '蓝队' : '红队'} ${Math.max(b, r)} 比 ${Math.min(b, r)} 获胜！`);
}
export function onTactics(state, team, tactic) {
  const label = { ATTACK: '全线压上进攻', BALANCED: '攻守平衡', DEFEND: '收缩防守' }[tactic];
  say(state, `${teamName(team)}调整战术：${label}。`);
}
export function onNearMiss(state) { say(state, '皮球擦着立柱飞出底线，太可惜了！'); }
export { TEAMS };
