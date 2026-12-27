import * as THREE from 'three';
import { TANK, RULES, OPT, TENSION, KING, CUTOFF } from '../config.js';
import { parseCommand } from './commands.js';
import { pickFish, isBig, cellsOf, scoreOf } from './rules.js';
import { BigFight } from './tension.js';
import { King, Vote } from './coop.js';
import { GIFT, resolveGift, mapCatalog } from './gifts.js';
import { RARITY } from './species.js';
import { t, nm, giftText } from './i18n.js';
import { clamp, lerp } from '../core/noise.js';

const COLORS = ['#ff5a3c', '#ffd23f', '#3fd0ff', '#ff7ac0', '#7cf07a', '#ffffff', '#ff9a2e', '#b99bff', '#36e6c0', '#ff4470', '#d7ff4a', '#5b9dff', '#ffb59e', '#4af0ff', '#f4c0ff', '#ffe9a0'];
const rnd = (a, b) => a + Math.random() * (b - a);
const L = TANK.water, STEP = .5;
// 先坐中间再向两边散开，人少时构图也好看
const SEATS = [7, 9, 5, 11, 3, 13, 8, 1, 14, 6, 10, 4, 12, 2, 15, 0];
const SIDE = { left: -1, mid: 0, right: 1 };
const _p = new THREE.Vector3(), _w = new THREE.Vector3(), GOLD = new THREE.Color(1, .72, .2);

export class Game {
  constructor({ school, tackle, water, particles, stage, hud, audio, fx }) {
    Object.assign(this, { school, tackle, water, particles, stage, hud, audio, fx });
    this.players = new Map(); this.queue = [];
    this.time = 0; this.left = OPT.round; this.phase = 'play'; this.grace = 0;
    this.energy = 0; this.king = null; this.pendingGold = [];
    this.vote = null; this.nextVote = null; this.parade = null;
    this.nests = []; this.guards = [];
    this.bank = new Map(); this.invite = null;
    this.seen = new Set(); this.activity = new Map(); this.kept = new Map(); this.goldIds = new Set();
    this.catalog = null; this.landed = 0;
  }

  // ———————————— 事件入口：弹幕、点赞、礼物都从这里进 ————————————
  /** ev: {type, id?, at?, user:{id,name,avatar}, text?, count?, name?, diamonds?} */
  handle(ev) {
    if (ev.type === 'catalog') { this.catalog = mapCatalog(ev.gifts || []); return; }
    const u = ev.user; if (!u?.id) return;
    if (ev.id) { // 按唯一编号去重
      if (this.seen.has(ev.id)) return;
      this.seen.add(ev.id); if (this.seen.size > 6000) for (const k of this.seen) { this.seen.delete(k); if (this.seen.size <= 4000) break; }
    }
    this.activity.set(u.id, this.time);
    const p = this.find(u.id); if (p) p.idle = 0;
    if (ev.type === 'chat') this.command(u, p, parseCommand(ev.text), ev.at ?? this.time * 1000);
    else if (ev.type === 'like' && p) this.water.drop(p.rig.bob.x, p.rig.bob.z, .16, -.06);
    else if (ev.type === 'gift') this.gift(u, resolveGift(ev), Math.max(1, ev.count | 0), ev);
  }

  find(id) { const p = this.players.get(id); return p && p.state !== 'gone' ? p : null; }
  byNo(n) { return [...this.players.values()].find((p) => p.no === n && p.state !== 'gone') || null; }
  get active() { let n = 0; for (const at of this.activity.values()) n += this.time - at <= KING.active; return n; }

  command(u, p, { cmd, n }, at) {
    if (cmd === 'leave') { if (p) this.leave(p); else this.queue = this.queue.filter((q) => q.id !== u.id); return; }
    const dir = SIDE[cmd];
    if (dir && this.vote) { this.vote.vote(u.id, dir); this.audio.play('tick'); if (p) return; } // 投票期间左右只算票
    // 一条“拉”只做一件事：鱼王优先，已出过力的才作用于自己的线
    const kingPull = cmd === 'pull' && this.king?.core.pull(u);
    if (!p) { this.join(u); p = this.find(u.id); }
    if (kingPull) { this.onKingPull(u, p); return; }
    if (cmd === 'net' && n) return this.net(u, n, at);
    if (cmd === 'guard' && n) return this.guard(u, n);
    if (!p) return;
    if (dir !== undefined) { p.zone = dir; this.hud.pop(p, `${t.next_cast}${t.zones[dir + 1]}`, p.color); }
    else if (cmd === 'deep' || cmd === 'shallow') p.depth = clamp(p.depth + (cmd === 'deep' ? 1.7 : -1.7), 1.3, 6.0);
    else if (cmd === 'find') { if (this.time >= (p.findAt || 0)) { p.findAt = this.time + RULES.findCooldown; p.findLeft = 1; } }
    else if (cmd === 'swap') this.swap(p);
    else if (cmd === 'pull' || cmd === 'ease') {
      const F = p.fight;
      if (!F) { if (p.state === 'lure') p.cached = cmd; }      // 咬钩前的提前输入，留给第一个窗口
      else if (F.big) F.core.act(cmd);
      else if (cmd === 'pull' && F.speed === 1) { F.speed = 5; this.audio.play('reel'); }
    }
  }

  net(u, n, at) {
    const q = this.byNo(n); if (!q || q.id === u.id || !q.fight?.big || q.after) return;
    if (q.fight.core.net(u.id, at)) { (q.netUsers ||= new Map()).set(u.id, u); this.hud.pop(q, `${u.name} ${t.net_in}`, '#9ff0d0'); }
  }

  // ———————————— 入场 / 离场 ————————————
  join(u) {
    if (this.players.has(u.id)) return null; // 正在收竿离场
    const waiting = this.queue.findIndex((q) => q.id === u.id), used = new Set([...this.players.values()].map((p) => p.rig.slot));
    const old = this.kept.get(u.id), slot = old && !used.has(old.slot) ? old.slot : SEATS.find((s) => !used.has(s)); // 回来尽量坐原位、同号同色
    if (slot === undefined) {
      if (waiting < 0) { this.queue.push(u); this.hud.feed(u, `${t.full} ${this.queue.length}`); }
      return null;
    }
    if (waiting >= 0) this.queue.splice(waiting, 1);
    const rig = this.tackle.rigs[slot];
    const p = {
      id: u.id, user: u, rig, no: slot + 1, color: COLORS[slot], zone: Math.sign(Math.round(rig.rest.x / 2.6)), depth: rnd(2.0, 5.4),
      score: old?.score || 0, kg: old?.kg || 0, assists: old?.assists || 0, caught: 0,
      idle: 0, state: 'enter', t: 0, fight: null, fish: null, anim: [], after: null, cached: null, netUsers: null,
      star: 0, starLeft: 0, reel: 0, mirror: null, findLeft: 0,
    };
    Object.assign(rig, { showTo: 1, tension: 0, taut: 0, bobShow: 0, cast: -.9, gold: this.goldIds.has(u.id), star: 0, warn: 0, press: 0, pulse: -1, hl: 0, lit: 0 });
    rig.color.set(p.color); rig.bob.copy(rig.base); rig.hook.copy(rig.base);
    this.players.set(u.id, p);
    this.hud.addPlayer(p); this.hud.feed(u, `${p.no}${t.no} ${t.joined}`, p.color); this.audio.play('join');
    const b = this.bank.get(u.id); // 之前送的礼物现在启用
    if (b) { this.bank.delete(u.id); for (const [k, n] of b.items) this.apply(p, u, GIFT[k], n); }
    if (this.invite?.user.id === u.id) this.invite = null;
    return p;
  }

  leave(p) {
    if (p.state === 'gone') return;
    if (p.star) this.store(p.user, 'star', p.star);
    if (p.reel) this.store(p.user, 'reel', p.reel);
    for (const g of this.guards) if (g.target === p && g.st === 'idle') { // 被护的人走了，河豚回到送出者
      const home = g.from.id !== p.id && this.find(g.from.id);
      if (home) g.target = home; else { this.store(g.from, 'puffer', 1); g.st = 'done'; }
    }
    this.dropFish(p);
    this.kept.set(p.id, { slot: p.rig.slot, score: p.score, kg: p.kg, assists: p.assists });
    p.state = 'gone'; p.t = 0; p.mirror = null; p.rig.showTo = 0; p.rig.star = 0;
    this.hud.removePlayer(p);
  }

  dropFish(p) {
    const f = p.fish;
    if (f) { if (f.practice) this.school.remove(f); else if (f.mode === 'air') this.school.recycle(f); else { f.mode = 'swim'; f.owner = null; f.glow = 0; f.pick(); f.cruise *= 2; } }
    Object.assign(p, { fish: null, fight: null, after: null, anim: [], netUsers: null, cached: null });
    Object.assign(p.rig, { taut: 0, tension: 0, warn: 0 });
  }

  // ———————————— 礼物 ————————————
  gift(u, g, count, ev) {
    if (!g) { this.hud.feed(u, `${t.thanks} ${ev.name || ''}`, '#ffd24a'); return; } // 没有映射：只致谢
    const total = this.hud.giftBar(u, g, count) || count;
    this.audio.play('gift');
    if (g.room) return this.room(u, g, total);
    const p = this.find(u.id);
    if (!p) { // 先引导本人下竿，绝不转给别人
      this.store(u, g.key, count); this.invite = { user: u, gift: g, t: 10 };
      this.hud.feed(u, `${t.sent} ${giftText(g).name}`, g.color); return;
    }
    this.apply(p, u, g, count);
  }

  store(u, key, n) { let b = this.bank.get(u.id); if (!b) this.bank.set(u.id, b = { user: u, items: new Map() }); b.items.set(key, (b.items.get(key) || 0) + n); }
  short(sec) { return this.phase !== 'play' || this.left < sec; }

  room(u, g) {
    if (g.key === 'gold') {
      if (this.king?.core.state === 'open') { const was = this.king.core.gold; this.king.core.gild(u); this.king.fish.gold = true; if (!was) { this.fx.burst(this.king.fish.pos); this.hud.banner(t.gilded, 'gold'); } }
      else if (!this.pendingGold.some((s) => s.id === u.id)) this.pendingGold.push(u); // 等当前事件结束 / 下一局，多份合并
    } else if (this.vote || this.parade) { // 进行中再次送达：合并成下一场，共同署名
      (this.nextVote ||= []).some((s) => s.id === u.id) || this.nextVote.push(u);
    } else if (this.short(CUTOFF.dj)) (this.nextVote ||= []).push(u);
    else this.startVote([u]);
    this.hud.feed(u, `${t.sent} ${giftText(g).name}${this.short(CUTOFF.king) ? ' · ' + t.later : ''}`, g.color);
  }

  startVote(users) { const p = this.find(users[0].id); this.vote = new Vote({ user: users[0], side: p ? p.zone : 0 }); this.vote.sponsors = users; this.audio.play('dj'); }

  apply(p, u, g, n) {
    const say = (x = '') => this.hud.feed(u, `${t.use} ${giftText(g).name}${x}`, g.color);
    if (g.key === 'star') { p.star += n; say(` ×${n}`); }
    else if (g.key === 'reel') { p.reel += n; say(n > 1 ? ` ×${n}` : ''); }
    else if (g.key === 'puffer') { for (let i = 0; i < n; i++) this.guards.push({ from: u, target: p, pick: 12, chosen: false, st: 'idle', t: 0 }); this.audio.play('puff'); say(); }
    else if (this.short(CUTOFF[g.key])) { this.store(u, g.key, 1); this.hud.feed(u, `${giftText(g).name} · ${t.later}`, g.color); }
    else if (g.key === 'bubble') {
      const old = this.nests.find((x) => x.zone === p.zone);
      if (old) { old.left = 6; old.by = u; } else this.nests.push({ zone: p.zone, left: 6, age: 0, by: u, dir: 0, n: 0, scan: 0 });
      this.audio.play('bubble'); say();
    } else if (g.key === 'mirror') {
      if (p.mirror) p.mirror.left = 8;
      else { const z = p.spotZone ?? p.zone, zone = z ? 0 : Math.random() < .5 ? -1 : 1; p.mirror = { left: 8, age: 0, zone, used: false, pos: this.spot(p, zone), knock: 0, next: 1.4 }; }
      this.audio.play('drip'); say();
    }
  }

  /** “护7”：12 秒内把自己送的河豚指给别人 */
  guard(u, n) {
    const q = this.byNo(n), g = this.guards.find((g) => g.from.id === u.id && g.st === 'idle' && !g.chosen && g.pick > 0);
    if (!q || !g) return;
    g.target = q; g.chosen = true; g.t = 0; this.audio.play('puff');
    this.hud.feed(u, `${t.guards} ${q.no}${t.no} ${q.user.name}`, GIFT.puffer.color);
  }

  swap(p) {
    const m = p.mirror; if (!m || m.used || p.state !== 'wait') return; // 已咬钩时只保留侦察
    m.used = true; p.state = 'swap'; p.t = 0; p.from = p.spot.clone(); p.to = m.pos.clone(); m.pos = p.from.clone();
    const z = p.spotZone; p.spotZone = m.zone; m.zone = z; this.audio.play('drip');
  }

  // ———————————— 鱼王 ————————————
  startKing(gold, sponsors) {
    const fish = this.school.spawn(gold ? 'goldking' : 'shark');
    fish.mode = 'king'; fish.pos.set(0, 1.9, -1.2); fish.goal.set(0, 4, .5);
    this.king = { core: new King({ active: this.active, gold, sponsors }), fish, t: 0, end: 0, seat: new Map() };
    this.stage.shake = .8; this.stage.pushTarget = 1; this.hud.banner(gold ? t.goldIn : t.bossIn, gold ? 'gold' : 'boss'); this.audio.play('boss');
  }
  onKingPull(u, p) {
    this.king.seat.set(u.id, p); // 有竿的从竿尖连光线，没竿的从缸沿连
    this.audio.play('string'); if (p) this.hud.pop(p, t.pulled, '#ffd24a');
  }
  updateKing(dt) {
    const K = this.king;
    if (!K) {
      if (this.short(CUTOFF.king)) return;
      if (this.pendingGold.length) this.startKing(true, this.pendingGold.splice(0));
      else if (this.energy >= KING.full) { this.energy -= KING.full; this.startKing(false, []); }
      return;
    }
    const f = K.fish, st = K.core.step(dt); K.t += dt;
    if (st === 'open') {
      const a = K.t * .8; f.goal.set(Math.sin(a) * 2.1, 4.1 + Math.sin(a * 1.7) * .9, .7 + Math.cos(a) * .6);
      if (K.t < 1.6) this.fx.vortex(K.t); return;
    }
    const was = K.end; K.end += dt; const e = K.end;
    if (st === 'win') {
      const G = 9, V = 9.9, y0 = L - 1.2, T0 = .55; // 先绷线蓄力，再按抛物线跃起
      if (e < T0) { f.goal.set(-1.5, y0, .9); return; }
      if (was < T0) { f.mode = 'air'; f.yaw = 0; K.x0 = clamp(f.pos.x, -2, 0); this.audio.play('splash'); this.audio.play('big'); this.stage.shake = 1; this.stage.grade.uniforms.uFlash.value = .5; this.reward(K); }
      const tt = e - T0, vy = V - G * tt, y = y0 + V * tt - G * tt * tt / 2, py = f.pos.y;
      if (e < T0 + 2.6 && !K.back) {
        f.pos.set(lerp(K.x0, 1.7, clamp(tt / 2.2)), y, .9); f.pitch = clamp(Math.atan2(vy, 3.2), -1.2, 1.2); f.yaw = 0;
        if ((py < L) !== (y < L)) { this.particles.splash(f.pos.x, .9, 2.8); this.water.drop(f.pos.x, .9, 1.1, -.8); if (vy < 0) { K.back = true; f.mode = 'king'; f.goal.set(3, 1.5, -1.3); this.audio.play('splash'); } }
        else if (Math.random() < dt * 40) this.particles.sparkle(f.pos, GOLD, 1);
      } else f.fadeTo = 0;
      if (e > 4.6) this.endKing();
    } else { // 未达标：线松、下潜、只留金鳞
      if (!was) { this.audio.play('fail'); f.goal.set(3.4, 1.4, -1.5); }
      if (e > .4 && Math.random() < dt * 30) this.fx.wake(f);
      if (was < .8 && e >= .8) { f.fadeTo = 0; this.fx.scales(f.pos); this.hud.banner(`${t.missing1} ${K.core.missing} ${t.missing2}`, 'soft'); }
      if (e > 2.4) this.endKing();
    }
  }
  reward(K) { // 只给外观与合影，不加榜分
    for (const id of K.core.pullers.keys()) { this.goldIds.add(id); const p = this.find(id); if (p) p.rig.gold = true; }
    this.hud.photo(K.core); this.hud.feed({ name: t.all }, K.core.gold ? t.goldWin : t.bossWin, '#ffd24a');
  }
  endKing() { this.school.remove(this.king.fish); this.king = null; this.stage.pushTarget = 0; }

  // ———————————— 单个玩家的状态机 ————————————
  spot(p, zone) { // 同一水域里按座位错开，不叠漂
    const lane = ((p.rig.slot * 5) % 16) / 15 * 2 - 1;
    return new THREE.Vector3(clamp(RULES.zones[zone + 1] + lane * RULES.zoneHalf, -4.05, 4.05), L, clamp(p.rig.home.z + rnd(-.2, .2), -1.6, 2.3));
  }
  startCast(p) {
    const r = p.rig;
    this.dropFish(p);
    Object.assign(p, { state: 'cast', t: 0, from: r.tip.clone(), spot: this.spot(p, p.zone), spotZone: p.zone });
    p.starLeft = 0; r.star = 0;
    if (p.star > 0) { p.star--; p.starLeft = 8; r.star = 1; } // 连送的星光饵按竿启用
  }

  updatePlayer(p, dt) {
    const r = p.rig, sc = this.school;
    p.t += dt; p.idle += dt;
    if (p.idle > RULES.idleLeave && p.state === 'wait') return this.leave(p);
    if (r.pulse >= 0 && (r.pulse += dt * 1.6) > 1.3) r.pulse = -1;
    if (p.mirror) this.updateMirror(p, dt);

    if (p.state === 'gone') { if (r.show <= .01) this.players.delete(p.id); return; }
    if (p.state === 'enter') { r.cast = lerp(r.cast, 0, dt * 2); r.bob.copy(r.tip); r.hook.copy(r.tip); r.hook.y -= .5; if (p.t > .9) this.startCast(p); return; }

    if (p.state === 'cast') { // 后摆 → 前甩 → 落水
      const T = p.t;
      r.cast = T < .38 ? lerp(0, -.75, Math.sin(T / .38 * 1.57)) : lerp(-.75, .16, clamp((T - .38) / .16)) * (1 - clamp((T - .62) / .4));
      if (T < .5) { r.bobShow = lerp(r.bobShow, 1, dt * 9); r.bob.copy(r.tip); r.bob.y -= .5; r.hook.copy(r.bob); r.hook.y -= .4; p.from.copy(r.bob); }
      else {
        const k = clamp((T - .5) / .55); r.bobShow = 1;
        r.bob.lerpVectors(p.from, p.spot, k); r.bob.y = lerp(p.from.y, L, k * k) + Math.sin(k * Math.PI) * .7;
        r.hook.copy(r.bob); r.hook.y -= .4;
        if (r.star) this.fx.trail(r.hook);
        if (k >= 1) { p.state = 'wait'; p.t = 0; p.bite = rnd(2.2, 6.5); r.cast = 0; this.water.drop(p.spot.x, p.spot.z, .28, -.34); this.particles.splash(p.spot.x, p.spot.z, .35); this.audio.play('plop'); if (r.star) this.fx.halo(p.spot); }
      }
      return;
    }
    if (p.state === 'swap') { // 主钩沿弧线移到镜漂位置
      const k = clamp(p.t / .7), e = k * k * (3 - 2 * k);
      r.bob.lerpVectors(p.from, p.to, e); r.bob.y = L + Math.sin(k * Math.PI) * 1.1;
      r.hook.lerp(_p.copy(r.bob).setY(r.bob.y - .6), dt * 12);
      if (k >= 1) { p.spot = p.to; p.state = 'wait'; p.t = 0; p.bite = rnd(1.5, 5); this.water.drop(p.to.x, p.to.z, .28, -.3); this.audio.play('plop'); }
      return;
    }

    if (p.state === 'wait' || p.state === 'lure') {
      const n = this.time, near = p.state === 'lure' && p.fish.pos.distanceTo(r.hook) < p.fish.size * .5 + .8;
      r.bob.set(p.spot.x + Math.sin(n * .5 + r.phase) * .07, L + Math.sin(n * 1.6 + r.phase) * .035 - (near ? Math.abs(Math.sin(n * 13)) * .16 : 0), p.spot.z);
      if (near && Math.random() < dt * 9) { this.water.drop(r.bob.x, r.bob.z, .16, -.10); this.fx.bubble(r.hook); }
      const hy = Math.max(L - p.depth, TANK.sand + 1.1);
      r.hook.x = lerp(r.hook.x, r.bob.x + Math.sin(n * .7 + r.phase) * .16, dt * 2);
      r.hook.z = lerp(r.hook.z, r.bob.z + Math.cos(n * .6 + r.phase) * .1, dt * 2);
      r.hook.y = lerp(r.hook.y, hy, dt * 1.5);
      if (p.starLeft > 0) this.updateStar(p, dt); else r.star = 0;
    }
    if (p.state === 'wait') {
      if (this.phase === 'play' && p.reel > 0 && this.left < CUTOFF.practiceAt && this.left > CUTOFF.practiceMin && p.t > .6) return this.startPractice(p);
      if (p.t > p.bite && this.phase === 'play' && this.left > 8) {
        const big = this.left > CUTOFF.big, free = sc.fish.filter((f) => f.mode === 'swim' && f.fade > .9 && !f.sp.boss && (big || !isBig(f.sp)));
        const f = pickFish(p.forceBig ? free.filter((f) => isBig(f.sp)) : free) || null; p.forceBig = false;
        if (f) { p.fish = f; f.owner = p; f.mode = 'lure'; p.state = 'lure'; p.t = 0; } else p.bite = p.t + 1;
      }
      return;
    }
    if (p.state === 'lure') {
      const f = p.fish; f.goal.copy(r.hook);
      f.mouth(_p);
      if (_p.distanceTo(r.hook) < .38 || p.t > 7) this.bite(p, f);
      return;
    }
    if (p.state === 'fight') return this.updateFight(p, dt);
    if (p.state === 'land') return this.updateLand(p, dt);
    if (p.state === 'rest') { r.bob.lerp(_p.set(r.tip.x, r.tip.y - .8, r.tip.z), dt * 6); r.hook.copy(r.bob); r.hook.y -= .4; if (p.t > .7) this.startCast(p); }
  }

  updateStar(p, dt) { // 只标出靠近的鱼并让它们好奇绕圈，不锁鱼、不改概率
    const h = p.rig.hook; p.starLeft -= dt;
    this.fx.twinkle(h, dt);
    const near = this.school.fish.filter((f) => f.mode === 'swim' && !isBig(f.sp) && f.pos.distanceTo(h) < 2.6).sort((a, b) => a.pos.distanceToSquared(h) - b.pos.distanceToSquared(h)).slice(0, 3);
    near.forEach((f, i) => { const a = this.time * 1.5 + i * 2.1; f.goal.set(h.x + Math.cos(a) * .95, h.y + Math.sin(a * 1.3) * .35, h.z + Math.sin(a) * .7); f.wait = .6; f.glow = .55; });
  }

  updateMirror(p, dt) {
    const m = p.mirror; m.left -= dt; m.age += dt; m.knock = Math.max(0, m.knock - dt);
    if (m.left <= 0) { p.mirror = null; return; }
    if ((m.next -= dt) <= 0) { // 小鱼顶翻假漂，露出水下鱼影
      m.next = 2.6; const f = this.school.fish.find((f) => f.mode === 'swim' && !isBig(f.sp) && Math.abs(f.pos.x - m.pos.x) < 2.4);
      if (f) { f.goal.set(m.pos.x, L - .9, m.pos.z); f.wait = 1.6; f.glow = .7; }
      m.knock = .9; this.water.drop(m.pos.x, m.pos.z, .25, -.2);
    }
  }

  bite(p, f) {
    const r = p.rig, big = isBig(f.sp);
    p.state = 'fight'; p.t = 0; f.mode = 'hooked'; p.anim = []; p.after = null;
    p.fight = big
      ? { big, core: new BigFight({ need: cellsOf(f.sp), practice: !!f.practice, cached: p.cached }), p: 0, disp: TENSION.start, seed: rnd(0, 6), t: 0 }
      : { big, p: 0, speed: 1, dur: 3.6 + f.k * 1.2 + f.sp.rarity * 1.2, seed: rnd(0, 6), t: 0, disp: 40 };
    p.cached = null;
    r.bv.y -= 7; r.taut = 1; r.pulse = 0; // 沿鱼线跑一次光
    if (r.star) { this.fx.fuse(r); r.star = 0; p.starLeft = 0; }
    this.water.drop(r.bob.x, r.bob.z, .4, -.5); this.particles.splash(r.bob.x, r.bob.z, .5); this.audio.play('bite');
    this.hud.track(p);
  }

  startPractice(p) { // 卷线轮本局没派上用场：补演一条不计分的练习鱼
    const f = this.school.spawn('koi'); f.practice = true; f.owner = p; f.mode = 'lure'; f.fade = 1; f.pos.set(clamp(p.rig.hook.x + 1.6, -3, 3), p.rig.hook.y - .6, 0);
    p.fish = f; p.state = 'lure'; p.t = 0; this.hud.pop(p, t.practice, GIFT.reel.color);
  }

  guardOf(p) { return this.guards.find((g) => g.target === p && g.st === 'idle'); }

  updateFight(p, dt) {
    const f = p.fish, F = p.fight, r = p.rig; F.t += dt;
    if (F.big) {
      const C = F.core;
      if (!p.after) {
        const res = C.step(dt, { reel: p.reel > 0, puffer: !!this.guardOf(p) });
        if (res) {
          p.anim.push(...res.steps); p.animT = 0;
          for (const s of res.steps) { if (s.kind === 'reel') p.reel--; if (s.kind === 'puffer') this.guardOf(p).st = 'armed'; } // 实际触发才消耗
          if (res.result !== 'go') p.after = res.result;
        }
      }
      p.animT = (p.animT || 0) - dt;
      if (p.anim.length && p.animT <= 0) { this.playStep(p, p.anim.shift()); p.animT = STEP; }
      const showing = p.animTo !== undefined && (p.anim.length || p.animT > -.1) ? p.animTo : C.tension;
      F.disp = lerp(F.disp, showing, Math.min(1, dt * 7));
      F.p = lerp(F.p, C.progress / C.need, Math.min(1, dt * 3));
      if (p.after && !p.anim.length && p.animT < -.15) { const a = p.after; p.animTo = undefined; if (a === 'win') this.land(p); else this.snap(p); return; }
    } else { F.p += dt * F.speed / F.dur; if (F.p >= 1) return this.land(p); }

    const sprint = F.big && F.core.sprint && !p.after, a = F.t * (sprint ? 3.2 : 1.6) + F.seed, q = Math.min(1, F.p);
    const wide = ((1 - q * .7) * (.9 + f.size * .3) + .2) * (sprint ? 1.35 : 1);
    f.goal.set(p.spot.x + Math.sin(a) * wide, lerp(Math.max(TANK.sand + 1.2, L - p.depth - .8), L - .4 - f.size * .12, q) + Math.sin(a * 1.9) * .4 * (1 - q), clamp(p.spot.z + Math.cos(a * 1.3) * wide * .6, -1.4, 2.1));
    f.glow = .15;
    f.mouth(r.hook);
    r.bob.copy(r.hook); r.bobShow = lerp(r.bobShow, 0, dt * 8);
    r.warn = F.big ? clamp((F.disp - TENSION.green[1]) / 20) : 0;
    r.tension = lerp(r.tension, F.big ? .3 + F.disp / 100 * .85 + (sprint ? Math.sin(F.t * 38) * .06 : 0) : .5 + Math.sin(F.t * 9) * .1, dt * 9);
    r.pull.copy(r.hook).sub(r.tip).normalize();
    if (sprint && Math.random() < dt * 5) this.audio.play('drag');
    const top = f.pos.y > L - 1.1;
    if (Math.random() < dt * (top ? 9 : 2)) this.water.drop(r.hook.x, r.hook.z, top ? .4 : .2, top ? -.2 : -.06);
    if (top && Math.random() < dt * 2.4) this.particles.splash(f.pos.x, f.pos.z, .3 + f.size * .15);
  }

  playStep(p, s) { // 结算逐步演出，让观众看清张力怎么变
    p.animTo = s.to; const d = Math.round(s.to - s.from), n = `${d > 0 ? '+' : '−'}${Math.abs(d)}`;
    if (s.kind === 'net') {
      const u = p.netUsers.get(s.id), h = this.find(s.id);
      if (h) h.assists++; else { const k = this.kept.get(s.id); if (k) k.assists++; }
      this.fx.net(p, h); this.hud.pop(p, `${t.net} ${n}`, '#9ff0d0'); this.hud.feed(u, `${t.netted} ${p.no}${t.no} ${p.user.name}`, '#9ff0d0'); this.audio.play('net');
    } else if (s.kind === 'reel') { this.fx.arc(p); this.hud.pop(p, `${giftText(GIFT.reel).name} ${n}`, GIFT.reel.color); this.audio.play('zap'); }
    else if (s.kind === 'puffer') {
      const g = this.guards.find((g) => g.target === p && g.st === 'armed'); g.st = 'save'; g.t = 0; this.audio.play('boing');
      this.hud.pop(p, `${t.back60}`, GIFT.puffer.color);
      this.hud.feed(g.from, g.from.id === p.id ? t.selfSaved : `${t.saved} ${p.no}${t.no} ${p.user.name}`, GIFT.puffer.color);
    } else { this.hud.pop(p, `${s.auto ? t.auto : ''}${t[s.kind]} ${n}`, s.kind === 'pull' ? '#ffd24a' : '#9fd8ff', true); this.audio.play(s.kind === 'pull' ? 'reel' : 'ease'); p.rig.bv.y += s.kind === 'pull' ? 3 : -2; }
  }

  land(p) {
    const f = p.fish, r = p.rig;
    p.state = 'land'; p.t = 0; f.mode = 'air'; p.from = r.hook.clone(); p.fight = null; p.after = null; r.warn = 0;
    p.yaw0 = f.yaw; p.pitch0 = f.pitch; p.done = false;
    this.particles.splash(f.pos.x, f.pos.z, clamp(f.size * .75, .7, 2.6)); this.water.drop(f.pos.x, f.pos.z, .5 + f.size * .2, -.7); this.audio.play('splash');
    if (f.sp.rarity >= 3) this.stage.shake = 1;
  }
  snap(p) { // 脱钩：恢复普通垂钓，不扣已有渔获
    const practice = p.fish.practice; this.dropFish(p);
    p.rig.bv.y += 6; p.state = 'rest'; p.t = 0;
    if (!practice) this.hud.pop(p, t.lost, '#c9d6d8'); this.audio.play('snap');
  }

  updateLand(p, dt) { // 出水：弧线飞起，挂在竿尖下展示
    const r = p.rig, f = p.fish, k = clamp(p.t / .75), e = 1 - Math.pow(1 - k, 3), hold = f.sp.rarity >= 2 ? 3 : 2;
    _w.copy(r.tip); _w.y -= .55; _w.z += .6;
    r.hook.lerpVectors(p.from, _w, e); r.hook.y += Math.sin(k * Math.PI) * .5;
    const sw = Math.sin(p.t * 5) * .16 * Math.exp(-p.t * .6);
    r.hook.x += sw; r.bob.copy(r.hook);
    r.tension = lerp(r.tension, .22 + f.size * .1, dt * 6); r.pull.set(0, -1, 0);
    f.yaw = lerp(p.yaw0 % 6.283, Math.PI * .1 + Math.sin(p.t * 1.3) * .5, e); f.pitch = lerp(p.pitch0, 1.32 - sw * 1.5, e);
    const c = Math.cos(f.pitch); _p.set(Math.cos(f.yaw) * c, Math.sin(f.pitch), -Math.sin(f.yaw) * c);
    f.pos.copy(r.hook).addScaledVector(_p, -f.size * .5);
    f.glow = .05;
    if (Math.random() < dt * 14 * Math.exp(-p.t)) this.particles.drip(f.pos);
    if (k >= 1 && !p.done) { p.done = true; this.award(p, f); }
    if (p.t > hold) f.fadeTo = 0;
    if (p.t > hold + .45) {
      p.fish = null; r.taut = 0; r.tension = 0;
      if (f.practice) this.school.remove(f); else this.school.recycle(f);
      p.state = 'rest'; p.t = 0;
    }
  }

  award(p, f) {
    if (f.practice) { p.reel = 0; this.hud.pop(p, t.practiceEnd, GIFT.reel.color); return; }
    if (f.owner !== p || f.settled) return; // 每条鱼只结算给一个钓手
    f.settled = true; this.landed++;
    const pts = scoreOf(f.key, f.k), rar = RARITY[f.sp.rarity];
    p.score += pts; p.kg += f.weight; p.caught++; this.energy += KING.per;
    this.hud.pop(p, `${nm(f.sp)} +${pts}${t.pts}`, rar.color);
    this.hud.feed(p.user, `${t.got} ${nm(f.sp)} ${f.weight.toFixed(1)}kg`, rar.color);
    this.particles.sparkle(f.pos, new THREE.Color(rar.color), 12 + f.sp.rarity * 26);
    this.audio.play(f.sp.rarity >= 2 ? 'big' : 'win');
    if (f.sp.rarity >= 3) { this.stage.grade.uniforms.uFlash.value = .5; this.hud.catchCard(p, f, pts, rar); }
  }

  // ———————————— 镜头焦点：最多一根主线 + 两条辅助线 ————————————
  updateFocus(dt) {
    const c = [];
    for (const p of this.players.values()) {
      const F = p.fight; let s = 0;
      if (F?.big) s = 100 + F.core.tension + (F.core.sprint ? 20 : 0) + (p.rig.hl === 2 ? 12 : 0); // 滞回，避免主角来回跳
      else if (p.findLeft > 0) s = 90;
      else if (F && F.t < 1.2) s = 60;
      else if (p.mirror) s = 30; else if (p.rig.star) s = 20;
      if (s) c.push([s, p]);
    }
    c.sort((a, b) => b[0] - a[0]);
    const top = c.slice(0, 3).map((x) => x[1]);
    for (const p of this.players.values()) {
      const i = top.indexOf(p); p.rig.hl = i === 0 ? 2 : i > 0 ? 1 : 0;
      p.rig.lit = p.findLeft > 0 && i >= 0 ? 1 : 0; if (p.rig.lit) p.findLeft -= dt; // 排不上就等，轮到时亮满 1 秒
    }
    this.focus = top;
    const z = [0, 0, 0]; for (const p of this.players.values()) if (p.spotZone !== undefined) z[p.spotZone + 1]++;
    for (const p of this.players.values()) p.rig.mini = p.spotZone !== undefined && z[p.spotZone + 1] > 5 && !p.fight && p.state !== 'lure' ? .72 : 1;
  }

  /** 画面上唯一的大口令 */
  prompt() {
    const K = this.king?.core;
    if (K?.state === 'open') return { kind: 'king', who: t.all, cmd: t.w_pull, tail: `${K.pullers.size}/${K.need}`, left: Math.ceil(K.left) };
    if (this.vote) return { kind: 'vote', who: `${t.w_left} ${this.vote.count(-1)}`, cmd: t.voteCmd, tail: `${this.vote.count(1)} ${t.w_right}`, left: Math.ceil(this.vote.left) };
    const p = this.focus?.[0], C = p?.fight?.big && !p.after && p.fight.core;
    if (C) return C.help
      ? { kind: 'net', who: `${p.no}${t.no}${t.danger}`, cmd: `${t.w_net}${p.no}`, tail: t.helpHim, left: Math.ceil(C.left) }
      : { kind: 'pull', who: `${p.no}${t.no} ${p.user.name}`, cmd: C.tension > TENSION.autoEase + 10 ? t.w_ease : t.w_pull, tail: '', left: Math.ceil(C.left) };
    if (this.invite) return { kind: 'invite', who: this.invite.user.name, cmd: t.w_join, tail: `${t.claim} ${giftText(this.invite.gift).name}` };
    return null;
  }

  ranking() { return [...this.players.values()].filter((p) => p.state !== 'gone').sort((a, b) => b.score - a.score); }

  update(dt) {
    this.time += dt;
    for (const p of [...this.players.values()]) this.updatePlayer(p, dt);
    this.updateKing(dt); this.updateFocus(dt);
    if (this.queue.length && this.players.size < RULES.maxPlayers) this.join(this.queue[0]);
    if (this.invite && (this.invite.t -= dt) <= 0) this.invite = null;

    for (const n of this.nests) { // 低频刷新方向，鱼走了就如实说
      n.left -= dt; n.age += dt;
      if ((n.scan -= dt) <= 0) {
        n.scan = .6; const x = RULES.zones[n.zone + 1], fs = this.school.fish.filter((f) => f.mode === 'swim' && !f.sp.boss && Math.abs(f.pos.x - x) < 1.55);
        n.n = fs.length; n.dir = Math.sign(Math.round(fs.reduce((s, f) => s + f.vel.x, 0) * 10)); for (const f of fs) f.glow = .4;
      }
      if (n.left <= 0) this.audio.play('pop2');
    }
    this.nests = this.nests.filter((n) => n.left > 0);

    for (const g of this.guards) { g.t += dt; g.pick -= dt; if ((g.st === 'save' && g.t > 1.8) || (g.st === 'bye' && g.t > 1.2)) g.st = 'done'; }
    this.guards = this.guards.filter((g) => g.st !== 'done');

    if (this.vote && (this.vote.left -= dt) <= 0) { this.parade = { dir: this.vote.winner(), t: 0, sponsors: this.vote.sponsors }; this.vote = null; this.audio.play('wave'); this.hud.banner(this.parade.dir < 0 ? t.goLeft : t.goRight, 'soft'); }
    if (this.parade && (this.parade.t += dt) > 6) this.parade = null;
    if (!this.vote && !this.parade && this.nextVote && !this.short(CUTOFF.dj)) { this.startVote(this.nextVote); this.nextVote = null; }

    this.clock(dt);
  }

  clock(dt) {
    this.left -= dt;
    if (this.phase === 'play' && this.left <= 0) { this.phase = 'closing'; this.grace = RULES.grace; } // 等搏鱼和鱼王收尾，不截断
    if (this.phase === 'closing') {
      this.left = 0; this.grace -= dt;
      const busy = this.king || [...this.players.values()].some((p) => p.state === 'fight' || p.state === 'land');
      if (busy && this.grace > 0) return;
      for (const p of this.players.values()) if (p.state === 'fight' || p.state === 'lure') { this.dropFish(p); p.state = 'rest'; p.t = 0; }
      if (this.king) this.endKing();
      for (const g of this.guards) if (g.st === 'idle') { g.st = 'bye'; g.t = 0; } // 没遇到险情：河豚放气退场
      this.phase = 'result'; this.left = 12; this.hud.result(this.ranking()); this.audio.play('big');
    } else if (this.phase === 'result' && this.left <= 0) {
      this.phase = 'play'; this.left = OPT.round; this.kept.clear(); this.goldIds.clear(); this.hud.result(null);
      for (const p of this.players.values()) {
        p.score = p.caught = p.kg = p.assists = 0; p.rig.gold = false;
        const b = this.bank.get(p.id); if (b) { this.bank.delete(p.id); for (const [k, n] of b.items) this.apply(p, p.user, GIFT[k], n); } // 上局末顺延的
      }
    }
  }
}
