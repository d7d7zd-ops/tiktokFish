import * as THREE from 'three';
import { KING, TANK, RULES, TENSION } from '../config.js';
import { GIFTS, GIFT } from '../game/gifts.js';
import { t, nm, giftText } from '../game/i18n.js';

// 观众昵称/头像是外部输入：一律 textContent，头像只接受 https
const el = (cls, text, tag = 'div') => { const e = document.createElement(tag); e.className = cls; if (text != null) e.textContent = text; return e; };
const put = (e, s) => { if (e.textContent !== s) e.textContent = s; };
export function avatar(u, color = '#2b6f78') {
  const a = el('av', [...(u.name || '?')][0].toUpperCase()); a.style.background = color;
  if (/^https:\/\//.test(u.avatar || '')) { const i = new Image(); i.referrerPolicy = 'no-referrer'; i.onload = () => a.replaceChildren(i); i.src = u.avatar; }
  return a;
}
const v = new THREE.Vector3(), w = new THREE.Vector3();

export class Hud {
  constructor(root, stage) {
    this.stage = stage; this.tags = new Map(); this.bars = []; this.zones = [0, 1, 2].map(() => null);
    root.innerHTML = `<div class="tags"></div>
      <header><b></b><time></time></header><ol class="rank"></ol>
      <div class="king"><span></span><i><u></u></i><em></em></div>
      <div class="bars"></div><div class="banner"></div><div class="card"></div><div class="photo"></div>
      <footer><div class="cmd"></div><ul class="feed"></ul><div class="cta"><b></b><p></p><div class="guide"></div></div></footer>
      <section class="result"></section>`;
    this.$ = (s) => root.querySelector(s);
    this.$('header b').textContent = t.title; this.$('.cta b').textContent = t.join;
    for (const [k, d] of t.hints) { const s = el('', null, 'span'); s.append(el('', k, 'em'), ' ' + d); this.$('.cta p').append(s); }
    this.rankKey = ''; this.slow = 0; this.gi = -1; this.gt = 0;
    this.zoneEl = [0, 1, 2].map(() => { const e = el('zone'); this.$('.tags').append(e); return e; });
  }

  addPlayer(p) {
    const e = el('tag'), g = el('gauge'), fill = el('fill'), cells = el('cells'), num = el('num'), word = el('word'), inv = el('inv');
    e.style.setProperty('--c', p.color);
    g.append(el('green'), fill, num); const id = el('id'); id.append(avatar(p.user, p.color), el('no', p.no)); e.append(id, el('nm', p.user.name), inv, g, cells, word);
    const fl = el('fl', p.no); fl.style.setProperty('--c', p.color);
    this.$('.tags').append(fl, e);
    this.tags.set(p, { e, g, fill, cells, num, word, inv, fl, cls: '', cellKey: '', invKey: '' });
  }
  removePlayer(p) { const o = this.tags.get(p); if (o) { o.e.remove(); o.fl.remove(); } this.tags.delete(p); }
  track() {}

  project(p3) { v.copy(p3).project(this.stage.camera); return [(v.x * .5 + .5) * this.stage.w, (.5 - v.y * .5) * this.stage.h]; }

  pop(p, text, color, small) {
    const e = el('pop' + (small ? ' sm' : ''), text), [x, y] = this.project(p.rig.label);
    // 同一玩家连续飘字错开高度，结算顺序看得清
    const now = performance.now(); p.popN = now - (p.popAt || 0) < 700 ? (p.popN || 0) + 1 : 0; p.popAt = now;
    e.style.color = color; e.style.left = Math.max(this.stage.w * .2, Math.min(this.stage.w * .8, x)) + 'px'; e.style.top = y + (p.popN % 3) * this.stage.w * .042 + 'px';
    const old = this.$('.tags').querySelectorAll('.pop'); if (old.length > 14) old[0].remove();
    this.$('.tags').append(e); setTimeout(() => e.remove(), 2200);
  }
  feed(u, text, color = '#fff6e2') {
    const li = el('', null, 'li'), s = el('', text, 'span'); s.style.color = color;
    li.append(el('', u?.name || '', 'b'), s); const f = this.$('.feed'); f.append(li); while (f.children.length > 2) f.firstChild.remove();
  }

  /** 低价连送合并成一条身份条 */
  giftBar(u, g, n) {
    let b = this.bars.find((b) => b.u.id === u.id && b.g === g);
    if (!b) {
      if (this.bars.length > 2) this.bars.shift().e.remove();
      b = { u, g, n: 0, e: el('gbar'), x: el('x'), rest: el('rest') }; b.e.style.setProperty('--g', g.color);
      const who = el('who'); who.append(el('nm', u.name), el('what', giftText(g).name)); b.e.append(avatar(u, g.color), who, b.x, b.rest);
      this.$('.bars').append(b.e); this.bars.push(b);
    }
    b.n += n; b.t = 5; b.x.textContent = '×' + b.n; b.x.classList.remove('hit'); void b.x.offsetWidth; b.x.classList.add('hit');
  }

  banner(text, cls) { const b = this.$('.banner'); b.textContent = text; b.className = 'banner'; void b.offsetWidth; b.className = 'banner on ' + cls; }
  catchCard(p, f, pts, rar) {
    const c = this.$('.card'); c.replaceChildren(avatar(p.user, p.color), el('who', `${p.user.name} ${t.got}`), el('fish', nm(f.sp)), el('num', `${f.weight.toFixed(1)}kg`), el('num', `+${pts}${t.pts}`));
    c.style.setProperty('--r', rar.color); c.className = 'card'; void c.offsetWidth; c.className = 'card on';
  }
  /** 鱼王合影：只报协作，不报分。多位送出者轮播署名 */
  photo(core) {
    const c = this.$('.photo'), row = el('row'), us = [...core.pullers.values()];
    for (const u of us) { const d = el('one'); d.append(avatar(u, '#ffd24a'), el('nm', u.name)); row.append(d); }
    const by = el('by'); c.replaceChildren(el('h', t.together), row, el('what', core.gold ? t.goldWin : t.bossWin), by);
    let i = 0; const next = () => { const s = core.sponsors[i++ % core.sponsors.length]; by.textContent = `${s.name} ${t.called}`; };
    clearInterval(this.pi); if (core.sponsors.length) { next(); this.pi = setInterval(next, 1100); }
    this.$('.banner').className = 'banner'; c.classList.toggle('gold', core.gold); c.classList.remove('on'); void c.offsetWidth; c.classList.add('on'); setTimeout(() => clearInterval(this.pi), 4500);
  }
  result(list) {
    const r = this.$('.result'); r.classList.toggle('on', !!list); if (!list) return;
    r.replaceChildren(el('h', t.round));
    list.slice(0, 5).forEach((p, i) => { // 榜分、千克、助攻分开写
      const d = el('row r' + (i + 1)), n = el('two'); n.append(el('nm', p.user.name), el('kg', `${p.kg.toFixed(1)}kg${p.assists ? ` · ${t.assists} ${p.assists}` : ''}`));
      d.append(el('n', i + 1), avatar(p.user, p.color), n, el('sc', p.score + t.pts)); r.append(d);
    });
  }

  tag(p, o, game) {
    const r = p.rig, [x, y] = this.project(r.label), F = p.fight, C = F?.big && F.core;
    o.e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-112%)`; o.e.style.opacity = r.show;
    const inTank = p.state !== 'land' && p.state !== 'cast' && p.state !== 'enter' && p.state !== 'rest';
    const [bx, by] = this.project(w.copy(r.bobShow > .5 || !F ? r.bob : r.hook).setY((r.bobShow > .5 ? r.bob.y : r.hook.y) + .42));
    o.fl.style.transform = `translate(${bx.toFixed(1)}px,${by.toFixed(1)}px) translate(-50%,-100%)`; o.fl.style.opacity = inTank ? 1 : 0;
    const swap = p.mirror && !p.mirror.used && p.state === 'wait' && p.mirror.age > 1.2;
    const cls = [C ? (r.hl ? 'big' : 'big mini') : F ? 'small' : '', r.hl === 2 && F ? 'main' : '', C && F.disp > TENSION.green[1] ? 'hot' : '', swap ? 'swap' : '', p.after ? 'done' : '', r.gold ? 'gold' : ''].filter(Boolean).join(' ');
    if (cls !== o.cls) o.e.className = 'tag ' + (o.cls = cls);
    if (C) {
      o.fill.style.transform = `scaleX(${Math.min(1, F.disp / 100).toFixed(3)})`; put(o.num, String(Math.round(F.disp)));
      const ck = `${C.progress}/${C.need}`; if (ck !== o.cellKey) { o.cellKey = ck; o.cells.replaceChildren(...Array.from({ length: C.need }, (_, i) => el(i < C.progress ? 'on' : ''))); }
      put(o.word, C.sprint && !p.after ? `${t.sprint} ${t.send}「${t.w_ease}」` : C.action ? `${t[C.action]} ✓` : `${t.send}「${C.tension > TENSION.autoEase + 10 ? t.w_ease : t.w_pull}」${Math.ceil(C.left)}`);
    } else if (F) { o.fill.style.transform = `scaleX(${Math.min(1, F.p).toFixed(3)})`; put(o.word, F.speed > 1 ? '' : `${t.send}「${t.w_pull}」`); }
    else put(o.word, swap ? `${t.send}「${t.w_swap}」${Math.ceil(p.mirror.left)}` : '');
    const g = game.guards.filter((g) => g.target === p && g.st === 'idle').length, ik = `${p.star}|${p.reel}|${g}`;
    if (ik !== o.invKey) { o.invKey = ik; o.inv.replaceChildren(...[['star', p.star], ['reel', p.reel], ['puffer', g]].filter((x) => x[1]).map(([k, n]) => { const c = el('', n); c.style.background = GIFT[k].color; c.title = giftText(GIFT[k]).name; return c; })); }
  }

  update(dt, game) {
    for (const [p, o] of this.tags) this.tag(p, o, game);
    for (let i = 0; i < 3; i++) { // 泡泡窝：哪片水域、多少鱼、往哪走
      const n = game.nests.find((n) => n.zone === i - 1), e = this.zoneEl[i]; e.classList.toggle('on', !!n); if (!n) continue;
      const [x, y] = this.project(v.set(RULES.zones[i], 5.6, TANK.d / 2)); e.style.left = x + 'px'; e.style.top = y + 'px';
      put(e, n.n ? `${n.dir < 0 ? '◀ ' : ''}${n.n} ${t.fishHere}${n.dir > 0 ? ' ▶' : ''}` : t.fishGone);
    }
    for (const b of this.bars) {
      b.t -= dt; const own = game.find(b.u.id), rest = b.g.key === 'star' ? own?.star ?? game.bank.get(b.u.id)?.items.get('star') ?? 0 : 0;
      put(b.rest, rest ? (t.no ? `剩 ${rest}` : `${rest} left`) : ''); if (b.t <= 0) b.e.remove();
    }
    this.bars = this.bars.filter((b) => b.t > 0);
    if ((this.slow -= dt) > 0) return; this.slow = .2;

    const s = Math.max(0, Math.ceil(game.left)); put(this.$('time'), game.phase === 'play' ? `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}` : game.phase === 'closing' ? t.closing : `${t.next} ${s}`);
    const K = game.king?.core, k = this.$('.king'); k.classList.toggle('hot', !!K);
    put(k.children[0], K ? t.kingBar : t.boss); put(k.children[2], K ? `${K.pullers.size}/${K.need}` : `${Math.min(KING.full, game.energy)}`);
    this.$('.king u').style.transform = `scaleX(${K ? Math.min(1, K.pullers.size / K.need) : Math.min(1, game.energy / KING.full)})`;

    const c = game.prompt(), box = this.$('.cmd'), key = c ? [c.kind, c.who, c.cmd, c.tail, c.left].join('|') : '';
    if (key !== this.cmdKey) { this.cmdKey = key; box.className = 'cmd' + (c ? ' on k-' + c.kind : ''); if (c) box.replaceChildren(el('', c.who, 'span'), el('', c.kind === 'vote' ? c.cmd : `${t.send}「${c.cmd}」`, 'b'), el('', c.tail, 'span'), el('', c.left ?? '', 'i')); }

    const top = game.ranking().slice(0, 3), rk = top.map((p) => p.id + p.score).join();
    if (rk !== this.rankKey) { this.rankKey = rk; this.$('.rank').replaceChildren(...top.map((p) => { const li = el('', null, 'li'); li.append(avatar(p.user, p.color), el('nm', p.user.name), el('sc', p.score + t.pts)); return li; })); }

    if ((this.gt -= .2) <= 0) { // 礼物规则轮播公示；房间里没有的礼物不展示
      this.gt = 6; const list = game.catalog ? GIFTS.filter((g) => game.catalog[g.key]) : GIFTS, box = this.$('.guide');
      box.hidden = !list.length; if (!list.length) return;
      const g = list[this.gi = (this.gi + 1) % list.length], x = giftText(g), a = el('g1'), n = el('', x.name, 'b'); n.style.color = g.color;
      a.append(el('gem', `${game.catalog ? game.catalog[g.key] + ' · ' : t.no ? g.match[0] + ' · ' : ''}${g.diamonds}${t.gem}`), n, ' ' + x.what); box.replaceChildren(a, el('g2', x.rule));
    }
  }
}
