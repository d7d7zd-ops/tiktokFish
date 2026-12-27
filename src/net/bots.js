// 模拟观众：没有接直播间时，用来演示和压测。
const NAMES = ['Mia_Tan', '阿杰钓鱼', 'lucas.br', '小鱼干', 'Kevin99', 'Putri', '海边的风', 'Nguyen An', 'ZoeyW', '老王不空军', 'carlos_mx', '甜甜圈', 'Budi S', 'Emma', '夜钓人', 'TheReelDeal', 'Siti_', '大鱼海棠', 'Omar', '阿May', 'jack fishin', '柠檬'];
export class Bots {
  constructor(game, n = 13) { this.g = game; this.on = true; this.t = 0; this.max = n; this.list = []; this.next = .4; }
  update(dt) {
    if (!this.on) return;
    this.t += dt;
    if (this.list.length < this.max && this.t > this.next) {
      this.next = this.t + .5 + Math.random() * 1.6;
      const name = NAMES[this.list.length % NAMES.length], u = { id: 'bot' + this.list.length, name, avatar: '' };
      this.list.push(u); this.g.handle({ type: 'chat', user: u, text: ['加入', 'join', '钓鱼', 'fish', '1'][Math.random() * 5 | 0] });
    }
    for (const u of this.list) {
      const p = this.g.players.get(u.id), boss = this.g.bossFight();
      if (p?.fight ? Math.random() < dt * 1.5 : boss && Math.random() < dt * .3) this.g.handle({ type: 'chat', user: u, text: Math.random() < .5 ? '拉' : 'pull' });
      if (Math.random() < dt * .06) this.g.handle({ type: 'like', user: u, count: 5 + (Math.random() * 10 | 0) });
      if (p && Math.random() < dt * .015) this.g.handle({ type: 'chat', user: u, text: ['左', '右', '深', '浅'][Math.random() * 4 | 0] });
      if (p && Math.random() < dt * .004) this.g.handle({ type: 'gift', user: u, giftName: 'Rose', diamonds: [1, 1, 10, 100][Math.random() * 4 | 0] });
    }
  }
}
