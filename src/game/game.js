import * as THREE from 'three';
import { TANK, RULES, OPT } from '../config.js';
import { parseCommand } from './commands.js';
import { BAIT, giftToBait, pickFish, stepFight, scoreOf } from './rules.js';
import { RARITY } from './species.js';
import { t, nm } from './i18n.js';
import { clamp, lerp } from '../core/noise.js';

const COLORS = ['#ff5a3c', '#ffd23f', '#3fd0ff', '#ff7ac0', '#7cf07a', '#ffffff', '#ff9a2e', '#b99bff', '#36e6c0', '#ff4470', '#d7ff4a', '#5b9dff', '#ffb59e', '#4af0ff', '#f4c0ff', '#ffe9a0'];
const rnd = (a, b) => a + Math.random() * (b - a);
const L = TANK.water;
// 先坐中间再向两边散开，人少时构图也好看
const SEATS = [7, 9, 5, 11, 3, 13, 8, 1, 14, 6, 10, 4, 12, 2, 15, 0];
const _p = new THREE.Vector3(), _w = new THREE.Vector3();

export class Game {
  constructor({ school, tackle, water, particles, stage, hud, audio }) {
    Object.assign(this, { school, tackle, water, particles, stage, hud, audio });
    this.players = new Map(); this.queue = [];
    this.likes = 0; this.boss = null; this.time = 0;
    this.left = OPT.round; this.phase = 'play';
  }

  // ———————————— 事件入口：弹幕、点赞、礼物都从这里进 ————————————
  /** ev: {type:'chat'|'like'|'gift'|'follow', user:{id,name,avatar}, text?, count?, diamonds?, giftName?} */
  handle(ev) {
    const u = ev.user; if (!u || !u.id) return;
    let p = this.players.get(u.id);
    if (p) p.idle = 0;
    if (ev.type === 'chat') {
      const cmd = parseCommand(ev.text);
      this.hud.chat(u, ev.text);
      if (cmd === 'leave') { if (p) this.leave(p); else this.queue = this.queue.filter((q) => q.id !== u.id); return; }
      if (!p) { if (cmd === 'pull' && this.bossFight()) this.assist(.012); this.join(u); return; } // 任何弹幕都能入局，降低门槛
      if (cmd === 'pull') this.pull(p);
      else if (cmd === 'left' || cmd === 'right') this.recast(p, { dx: cmd === 'left' ? -1.3 : 1.3 });
      else if (cmd === 'deep' || cmd === 'shallow') this.recast(p, { dd: cmd === 'deep' ? 1.7 : -1.7 });
    } else if (ev.type === 'like') {
      const n = Math.max(1, ev.count | 0);
      if (!this.boss && this.phase === 'play') { this.likes += n; if (this.likes >= RULES.likesForBoss) this.spawnBoss(); }
      if (p?.fight) p.fight.boost = Math.min(.5, p.fight.boost + Math.min(.06, n * .004));
      if (this.bossFight()) this.assist(Math.min(.02, n * .0012));
    } else if (ev.type === 'gift') {
      if (!p) p = this.join(u, true);
      const d = Math.max(1, ev.diamonds | 0), lv = giftToBait(d);
      if (p) {
        p.bait = Math.max(p.bait, lv); p.baitLeft = 5;
        if (p.fight) p.fight.boost += .12 + lv * .12;
        this.particles.sparkle(p.rig.tip, new THREE.Color(1, .75, .25), 24 + lv * 14);
        this.hud.feed(u, `${t.bait} ${nm(BAIT[p.bait])}`, RARITY[lv].color);
      }
      this.audio.play('gift');
    }
  }

  join(u, vip) {
    const waiting = this.queue.findIndex((q) => q.id === u.id);
    const slot = SEATS.find((s) => ![...this.players.values()].some((p) => p.rig.slot === s));
    if (slot === undefined) {
      if (waiting < 0) { vip ? this.queue.unshift(u) : this.queue.push(u); this.hud.feed(u, `${t.full} ${this.queue.findIndex((q) => q.id === u.id) + 1}`); }
      return null;
    }
    if (waiting >= 0) this.queue.splice(waiting, 1);
    const rig = this.tackle.rigs[slot];
    const p = { id: u.id, user: u, rig, color: COLORS[slot], score: this.kept?.get(u.id) || 0, caught: 0, bait: 0, baitLeft: 0, idle: 0, dx: 0, depth: rnd(2.0, 5.8), state: 'enter', t: 0, fight: null, fish: null };
    rig.color.set(p.color); rig.showTo = 1; rig.tension = 0; rig.taut = 0; rig.bobShow = 0; rig.cast = -.9;
    rig.bob.copy(rig.base); rig.hook.copy(rig.base);
    this.players.set(u.id, p);
    this.hud.addPlayer(p); this.hud.feed(u, t.joined, p.color); this.audio.play('join');
    return p;
  }

  leave(p) {
    if (p.state === 'gone') return;
    this.dropFish(p);
    (this.kept ||= new Map()).set(p.id, p.score); // 本局内回来分数还在
    p.state = 'gone'; p.t = 0; p.rig.showTo = 0;
    this.hud.removePlayer(p);
  }

  dropFish(p) {
    const f = p.fish; if (!f) return;
    if (f.mode === 'air') this.school.recycle(f);
    else { f.mode = 'swim'; f.owner = null; f.glow = 0; f.pick(); f.cruise *= 2; }
    if (f === this.boss?.fish) this.boss.fish.owner = null;
    p.fish = p.fight = null; p.rig.taut = 0; p.rig.tension = 0;
  }

  pull(p) {
    if (p.fight) {
      if (this.time - (p.lastPull || 0) < .25) return; // 防刷屏
      p.lastPull = this.time;
      p.fight.boost = Math.min(.5, p.fight.boost + .055 / Math.sqrt(p.fight.power));
      this.audio.play('reel');
    } else if (this.bossFight()) this.assist(.03);
  }
  bossFight() { const o = this.boss?.fish.owner; return o?.fight ? o : null; }
  assist(k) { const f = this.bossFight().fight; f.boost = Math.min(.4, f.boost + k); }

  recast(p, { dx = 0, dd = 0 }) {
    p.dx = clamp(p.dx + dx, -2.6, 2.6); p.depth = clamp(p.depth + dd, 1.3, 6.4);
    if (p.state === 'wait') this.startCast(p);
  }

  // ———————————— 单个玩家的状态机 ————————————
  startCast(p) {
    const r = p.rig;
    p.state = 'cast'; p.t = 0; p.from = r.tip.clone();
    p.spot = new THREE.Vector3(clamp(r.home.x + p.dx + rnd(-.25, .25), -4.1, 4.1), L, clamp(r.home.z + rnd(-.3, .3), -1.6, 2.3));
    r.taut = 0; r.tension = 0; p.fish = p.fight = null;
    if (p.baitLeft > 0) p.baitLeft--; else p.bait = 0;
  }

  updatePlayer(p, dt) {
    const r = p.rig, sc = this.school;
    p.t += dt; p.idle += dt;
    if (p.idle > RULES.idleLeave && p.state === 'wait') return this.leave(p);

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
        if (k >= 1) { p.state = 'wait'; p.t = 0; p.bite = rnd(2.2, 6.5); r.cast = 0; this.water.drop(p.spot.x, p.spot.z, .28, -.34); this.particles.splash(p.spot.x, p.spot.z, .35); this.audio.play('plop'); }
      }
      return;
    }

    if (p.state === 'wait' || p.state === 'lure') {
      const n = this.time, near = p.state === 'lure' && p.fish.pos.distanceTo(r.hook) < p.fish.size * .5 + .8;
      r.bob.set(p.spot.x + Math.sin(n * .5 + r.phase) * .07, L + Math.sin(n * 1.6 + r.phase) * .035 - (near ? Math.abs(Math.sin(n * 13)) * .16 : 0), p.spot.z);
      if (near && Math.random() < dt * 9) this.water.drop(r.bob.x, r.bob.z, .16, -.10);
      const hy = Math.max(L - p.depth, TANK.sand + 1.1);
      r.hook.x = lerp(r.hook.x, r.bob.x + Math.sin(n * .7 + r.phase) * .16, dt * 2);
      r.hook.z = lerp(r.hook.z, r.bob.z + Math.cos(n * .6 + r.phase) * .1, dt * 2);
      r.hook.y = lerp(r.hook.y, hy, dt * 1.5);
    }
    if (p.state === 'wait') {
      if (p.t > p.bite && this.phase === 'play') {
        // 鱼王只认「拥有它的机会」的玩家：优先咬黄金饵，否则随机
        const free = sc.fish.filter((f) => f.mode === 'swim' && f.fade > .9 && !f.sp.boss);
        const b = this.boss, want = b && !b.fish.owner && b.fish.mode === 'swim' && this.time > b.ready && Math.random() < .25 + p.bait * .25;
        const f = want ? b.fish : pickFish(free, p.bait);
        if (f) { p.fish = f; f.owner = p; f.mode = 'lure'; p.state = 'lure'; p.t = 0; } else p.bite = p.t + 1;
      }
      return;
    }
    if (p.state === 'lure') {
      const f = p.fish; f.goal.copy(r.hook);
      f.mouth(_p);
      if (_p.distanceTo(r.hook) < .38 || p.t > 7) { // 咬钩
        p.state = 'fight'; p.t = 0; f.mode = 'hooked';
        p.fight = { p: f.sp.boss ? .3 : .38, t: 0, power: f.sp.power * lerp(.9, 1.12, f.k), boost: 0, seed: rnd(0, 6) };
        r.bv.y -= 7; r.taut = 1;
        this.water.drop(r.bob.x, r.bob.z, .4, -.5); this.particles.splash(r.bob.x, r.bob.z, .5); this.audio.play('bite');
        if (f.sp.boss) { this.stage.shake = 1; this.stage.pushTarget = 1; this.hud.banner(t.bossIn, 'boss'); }
      }
      return;
    }
    if (p.state === 'fight') {
      const f = p.fish, F = p.fight, res = stepFight(F, dt), a = F.t * 1.6 + F.seed;
      const wide = (1 - F.p) * (1.1 + f.size * .35) + .25;
      f.goal.set(p.spot.x + Math.sin(a) * wide, lerp(Math.max(TANK.sand + 1.2, L - p.depth - 1), L - .35 - f.size * .12, F.p) + Math.sin(a * 1.9) * .5 * (1 - F.p), clamp(p.spot.z + Math.cos(a * 1.3) * wide * .6, -1.4, 2.1));
      f.glow = .12 + F.boost;
      f.mouth(r.hook);
      r.bob.copy(r.hook); r.bobShow = lerp(r.bobShow, 0, dt * 8);
      r.tension = lerp(r.tension, .55 + .35 * clamp(F.surge) + F.boost * .6, dt * 9);
      r.pull.copy(r.hook).sub(r.tip).normalize();
      const nearTop = f.pos.y > L - 1.1;
      if (Math.random() < dt * (nearTop ? 9 : 2)) this.water.drop(r.hook.x, r.hook.z, nearTop ? .4 : .2, nearTop ? -.2 : -.06);
      if (nearTop && Math.random() < dt * 2.4) this.particles.splash(f.pos.x, f.pos.z, .3 + f.size * .15);
      if (res === 'win') {
        p.state = 'land'; p.t = 0; f.mode = 'air'; p.from = r.hook.clone(); p.fight = null;
        p.yaw0 = f.yaw; p.pitch0 = f.pitch;
        const pw = clamp(f.size * .75, .7, 2.6);
        this.particles.splash(f.pos.x, f.pos.z, pw); this.water.drop(f.pos.x, f.pos.z, .5 + f.size * .2, -.7); this.audio.play('splash');
        if (f.sp.rarity >= 3) this.stage.shake = 1;
      } else if (res === 'lose') {
        const boss = f.sp.boss; this.dropFish(p);
        r.bv.y += 6; p.state = 'rest'; p.t = 0;
        this.hud.pop(p, t.lost, '#c9d6d8'); this.audio.play('snap');
        if (boss) { this.boss.ready = this.time + 5; this.stage.pushTarget = 0; this.hud.banner(t.bossLose, ''); }
      }
      return;
    }
    if (p.state === 'land') { // 出水：弧线飞起，挂在竿尖下展示
      const f = p.fish, k = clamp(p.t / .75), e = 1 - Math.pow(1 - k, 3), hold = f.sp.rarity >= 2 ? 3.4 : 2.3;
      _w.copy(r.tip); _w.y -= .55; _w.z += .6;
      r.hook.lerpVectors(p.from, _w, e); r.hook.y += Math.sin(k * Math.PI) * .5;
      const sw = Math.sin(p.t * 5) * .16 * Math.exp(-p.t * .6);
      r.hook.x += sw; r.bob.copy(r.hook);
      r.tension = lerp(r.tension, .22 + f.size * .1, dt * 6); r.pull.set(0, -1, 0);
      // 侧面朝镜头、头上尾下
      const yaw = Math.PI * .1 + Math.sin(p.t * 1.3) * .5;
      f.yaw = lerp(p.yaw0 % 6.283, yaw, e); f.pitch = lerp(p.pitch0, 1.32 - sw * 1.5, e);
      const c = Math.cos(f.pitch); _p.set(Math.cos(f.yaw) * c, Math.sin(f.pitch), -Math.sin(f.yaw) * c);
      f.pos.copy(r.hook).addScaledVector(_p, -f.size * .5);
      f.glow = .05;
      if (Math.random() < dt * 14 * Math.exp(-p.t)) this.particles.drip(f.pos);
      if (k >= 1 && !p.done) { p.done = true; this.award(p, f); }
      if (p.t > hold) f.fadeTo = 0;
      if (p.t > hold + .45) {
        const boss = f === this.boss?.fish; p.done = false; p.fish = null; r.taut = 0; r.tension = 0;
        sc.recycle(f); if (boss) { this.boss = null; this.likes = 0; this.stage.pushTarget = 0; }
        p.state = 'rest'; p.t = 0;
      }
      return;
    }
    if (p.state === 'rest') { r.bob.lerp(_p.set(r.tip.x, r.tip.y - .8, r.tip.z), dt * 6); r.hook.copy(r.bob); r.hook.y -= .4; if (p.t > .7) this.startCast(p); }
  }

  award(p, f) {
    const pts = scoreOf(f.key, f.k), rar = RARITY[f.sp.rarity];
    p.score += pts; p.caught++;
    this.hud.pop(p, `${nm(f.sp)} +${pts}`, rar.color);
    this.hud.feed(p.user, `${t.got} ${nm(f.sp)} ${f.weight.toFixed(1)}kg`, rar.color);
    this.particles.sparkle(f.pos, new THREE.Color(rar.color), 12 + f.sp.rarity * 26);
    this.audio.play(f.sp.rarity >= 2 ? 'big' : 'win');
    if (f.sp.rarity >= 3) { this.stage.grade.uniforms.uFlash.value = .5; this.hud.catchCard(p, f, pts, rar); }
  }

  spawnBoss() {
    this.boss = { fish: this.school.spawn('shark'), ready: this.time + 4 };
    this.stage.shake = .8; this.hud.banner(t.bossIn, 'boss'); this.audio.play('boss');
  }

  ranking() {
    const all = new Map();
    for (const p of this.players.values()) if (p.state !== 'gone') all.set(p.id, p);
    return [...all.values()].sort((a, b) => b.score - a.score);
  }

  update(dt) {
    this.time += dt;
    for (const p of [...this.players.values()]) this.updatePlayer(p, dt);
    if (this.queue.length) {
      const free = SEATS.some((s) => ![...this.players.values()].some((p) => p.rig.slot === s));
      if (free) this.join(this.queue[0]);
    }
    this.left -= dt;
    if (this.left <= 0) {
      if (this.phase === 'play') { this.phase = 'result'; this.left = 12; this.hud.result(this.ranking()); this.audio.play('big'); }
      else { this.phase = 'play'; this.left = OPT.round; this.kept = new Map(); for (const p of this.players.values()) p.score = p.caught = 0; this.hud.result(null); }
    }
  }
}
