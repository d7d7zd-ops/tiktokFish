// 模拟观众：没有接直播间时，用来演示和压测。会按局面做出合理操作。
import { GIFTS } from '../game/gifts.js';
const NAMES = ['Mia_Tan', '阿杰钓鱼', 'lucas.br', '小鱼干', 'Kevin99', 'Putri', '海边的风', 'Nguyen An', 'ZoeyW', '老王不空军', 'carlos_mx', '甜甜圈', 'Budi S', 'Emma', '夜钓人', 'TheReelDeal', 'Siti_', '大鱼海棠', 'Omar', '阿May', 'jack fishin', '柠檬'];
export class Bots {
  constructor(game, n = 13) { this.g = game; this.on = true; this.gifts = true; this.t = 0; this.max = n; this.list = []; this.next = .4; }
  update(dt) {
    if (!this.on) return;
    this.t += dt;
    const G = this.g, hit = (rate) => Math.random() < dt * rate, say = (user, text) => G.handle({ type: 'chat', user, text }), any = (a) => a[Math.random() * a.length | 0];
    if (this.list.length < this.max && this.t > this.next) {
      this.next = this.t + .5 + Math.random() * 1.6;
      const u = { id: 'bot' + this.list.length, name: NAMES[this.list.length % NAMES.length], avatar: '' };
      this.list.push(u); say(u, any(['加入', 'join', '钓鱼', 'fish', '1']));
    }
    const sos = [...G.players.values()].find((p) => p.fight?.big && p.fight.core.help && !p.after);
    for (const u of this.list) {
      const p = G.find(u.id), C = p?.fight?.core;
      if (G.king?.core.state === 'open') { if (hit(.05)) say(u, '拉'); }
      else if (G.vote) { if (hit(.25)) say(u, any(['左', '右'])); }
      if (C) { if (hit(.3)) say(u, C.sprint ? (Math.random() < .75 ? '松' : '拉') : any(['拉', 'pull'])); } else if (p?.fight && hit(.3)) say(u, '拉');
      if (sos && sos !== p && hit(.04)) say(u, `抄${sos.no}`);
      if (p?.mirror && !p.mirror.used && hit(.2)) say(u, '换');
      if (p && hit(.012)) say(u, any(['左', '中', '右', '找竿']));
      if (this.gifts && hit(.004)) { const g = Math.random() < .5 ? GIFTS[0] : any(GIFTS); G.handle({ type: 'gift', user: u, name: g.match[0], diamonds: g.diamonds, count: g.key === 'star' ? 1 + (Math.random() * 5 | 0) : 1 }); }
    }
  }
}
