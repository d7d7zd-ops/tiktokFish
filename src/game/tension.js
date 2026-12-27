// 大鱼控线。纯逻辑：不碰渲染、不读时钟，全部由 step(dt) 推进。
import { TENSION as T } from '../config.js';

export class BigFight {
  /** need: 要前进几格才能上岸；practice: 练习鱼，一格且必冲刺 */
  constructor({ need = 2, practice = false, rand = Math.random, cached = null } = {}) {
    Object.assign(this, { need: practice ? 1 : need, practice, rand });
    this.tension = T.start; this.progress = 0; this.round = 0;
    this.reelUsed = false; this.helpers = new Set(); this.sprint = false;
    this.open(cached);
  }

  open(action = null) {
    this.round++; this.left = T.window; this.action = action; this.nets = [];
    // 冲刺不连续出现；第二个窗口必冲刺，保证每条大鱼都有一次“该松了”的时刻
    this.sprint = this.practice ? this.round === 1 : !this.sprint && (this.round === 2 || (this.round > 2 && this.rand() < 0.5));
    if (this.sprint) this.tension = Math.min(T.snap - 1, this.tension + T.sprint); // 断线只在窗口结束时判
  }

  /** 求助中：张力到了绿区以上，别人可以“抄N” */
  get help() { return this.tension > T.green[1]; }

  /** 每个窗口只取最后一个有效动作 */
  act(cmd) { this.action = cmd; }

  /** 抄网入队。at 为服务端时间，窗口关闭时最早的有效 */
  net(id, at = 0) {
    if (!this.help || this.helpers.has(id) || this.nets.some((n) => n.id === id)) return false;
    this.nets.push({ id, at }); return true;
  }

  /**
   * @param gear {reel:boolean, puffer:boolean} 窗口关闭那一刻可用的装备
   * @returns null | {steps:[{kind,from,to,id?,auto?}], result:'go'|'win'|'snap'}
   */
  step(dt, gear = {}) {
    this.left -= dt;
    return this.left > 0 ? null : this.settle(gear);
  }

  settle({ reel = false, puffer = false } = {}) {
    const steps = [], move = (kind, to, x) => { steps.push({ kind, from: this.tension, to, ...x }); this.tension = to; };
    // 1 抄网
    const n = [...this.nets].sort((a, b) => a.at - b.at)[0];
    if (n) { this.helpers.add(n.id); move('net', Math.max(0, this.tension - T.net), { id: n.id }); }
    // 2 卷线轮：只在大鱼冲刺时触发，同一条鱼最多一次
    if (reel && this.sprint && !this.reelUsed) { this.reelUsed = true; move('reel', Math.max(0, this.tension - T.reel)); }
    // 3 主动动作 / 自动控线
    const auto = !this.action, act = this.action || (this.tension > T.autoEase ? 'ease' : 'pull');
    if (act === 'pull') { this.progress++; move('pull', this.tension + T.pull, { auto }); }
    else move('ease', Math.max(0, this.tension - T.ease), { auto });
    // 4 河豚：将断线时拉回 60，这一步不前进
    if (this.tension >= T.snap && puffer) { if (act === 'pull') this.progress--; move('puffer', T.puffer); }
    // 5 先判断线，再判上岸
    if (this.tension >= T.snap) return { steps, result: 'snap' };
    if (this.progress >= this.need) return { steps, result: 'win' };
    this.open();
    return { steps, result: 'go' };
  }
}
