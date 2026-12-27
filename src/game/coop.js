// 全场协作：鱼王与鱼群点歌。纯逻辑。
import { KING } from '../config.js';

export const kingNeed = (active) => Math.max(1, Math.min(KING.need, active));

export class King {
  constructor({ active, gold = false, sponsors = [] }) {
    this.need = kingNeed(active); this.left = KING.window; this.enter = KING.enter;
    this.gold = gold; this.sponsors = [...sponsors]; this.pullers = new Map(); this.state = 'open';
  }
  /** 同一观众只计一次；入场动画期间也收 */
  pull(user) {
    if (this.state !== 'open' || this.pullers.has(user.id)) return false;
    this.pullers.set(user.id, user);
    if (this.pullers.size >= this.need) this.state = 'win';
    return true;
  }
  /** 金鳞礼物叠到进行中的鱼王上：加署名、保底 10 秒、不清进度 */
  gild(user) {
    this.gold = true; this.left = Math.max(this.left, KING.window);
    if (user && !this.sponsors.some((s) => s.id === user.id)) this.sponsors.push(user);
  }
  step(dt) {
    if (this.state !== 'open') return this.state;
    if (this.enter > 0) this.enter -= dt;
    else if ((this.left -= dt) <= 0) this.state = 'fail';
    return this.state;
  }
  get missing() { return this.need - this.pullers.size; }
}

export class Vote {
  /** side: 发起者所在半区 -1/0/1 */
  constructor({ user, side, seconds = 8 }) { this.sponsors = [user]; this.side = side; this.left = seconds; this.votes = new Map(); }
  vote(id, dir) { this.votes.set(id, dir); }
  count(dir) { let n = 0; for (const v of this.votes.values()) n += v === dir; return n; }
  /** 票平沿用发起者半区，中区默认右 */
  winner() { const l = this.count(-1), r = this.count(1); return l === r ? this.side || 1 : l > r ? -1 : 1; }
}
