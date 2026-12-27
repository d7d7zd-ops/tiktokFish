import * as THREE from 'three';
import { RULES } from '../config.js';
import { t, nm } from '../game/i18n.js';

// 观众昵称/头像是外部输入：一律 textContent，头像只接受 https
const el = (cls, text, tag = 'div') => { const e = document.createElement(tag); e.className = cls; if (text != null) e.textContent = text; return e; };
export function avatar(u, color = '#2b6f78') {
  const a = el('av', [...(u.name || '?')][0].toUpperCase()); a.style.background = color;
  if (/^https:\/\//.test(u.avatar || '')) { const i = new Image(); i.referrerPolicy = 'no-referrer'; i.onload = () => a.replaceChildren(i); i.src = u.avatar; }
  return a;
}
const v = new THREE.Vector3();

export class Hud {
  constructor(root, stage) {
    this.stage = stage; this.tags = new Map();
    root.innerHTML = `<div class="tags"></div>
      <header><b></b><time></time></header><ol class="rank"></ol>
      <div class="king"><span></span><i><u></u></i></div>
      <div class="banner"></div><div class="card"></div>
      <footer><ul class="feed"></ul><div class="cta"><b></b><p></p></div></footer>
      <section class="result"></section>`;
    this.$ = (s) => root.querySelector(s);
    this.$('header b').textContent = t.title; this.$('.cta b').textContent = t.join; this.$('.king span').textContent = t.boss;
    for (const [k, d] of t.hints) { const s = el('', null, 'span'); s.append(el('', k, 'em'), ' ' + d); this.$('.cta p').append(s); }
    this.rankKey = ''; this.slow = 0;
  }

  addPlayer(p) {
    const e = el('tag'), bar = el('bar'), fill = el('');
    bar.append(fill); e.style.setProperty('--c', p.color);
    const n = el('nm', p.user.name), st = el('st');
    e.append(avatar(p.user, p.color), n, bar, st); this.$('.tags').append(e);
    this.tags.set(p, { e, bar, fill, st, cls: '' });
  }
  removePlayer(p) { this.tags.get(p)?.e.remove(); this.tags.delete(p); }

  project(p3) { v.copy(p3).project(this.stage.camera); return [(v.x * .5 + .5) * this.stage.w, (.5 - v.y * .5) * this.stage.h]; }

  pop(p, text, color) {
    const e = el('pop', text), [x, y] = this.project(p.rig.tip);
    e.style.color = color; e.style.left = Math.max(this.stage.w * .16, Math.min(this.stage.w * .84, x)) + 'px'; e.style.top = y + 'px';
    this.$('.tags').append(e); setTimeout(() => e.remove(), 2200);
  }
  feed(u, text, color = '#fff6e2') {
    const li = el('', null, 'li'), b = el('', u.name, 'b'), s = el('', text, 'span'); s.style.color = color;
    li.append(b, s); const f = this.$('.feed'); f.append(li); while (f.children.length > 3) f.firstChild.remove();
  }
  chat() {}
  banner(text, cls) { const b = this.$('.banner'); b.textContent = text; b.className = 'banner'; void b.offsetWidth; b.className = 'banner on ' + cls; }
  catchCard(p, f, pts, rar) {
    const c = this.$('.card'); c.replaceChildren(avatar(p.user, p.color), el('who', `${p.user.name} ${t.got}`), el('fish', nm(f.sp)), el('num', `${f.weight.toFixed(1)}kg  +${pts}`));
    c.style.setProperty('--r', rar.color); c.className = 'card'; void c.offsetWidth; c.className = 'card on';
  }
  result(list) {
    const r = this.$('.result'); r.classList.toggle('on', !!list); if (!list) return;
    r.replaceChildren(el('h', t.round));
    list.slice(0, 5).forEach((p, i) => { const d = el('row r' + (i + 1)); d.append(el('n', i + 1), avatar(p.user, p.color), el('nm', p.user.name), el('sc', p.score)); r.append(d); });
  }

  update(dt, game) {
    for (const [p, o] of this.tags) {
      const [x, y] = this.project(p.rig.label);
      o.e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-112%)`;
      o.e.style.opacity = p.rig.show;
      const cls = p.fight ? 'fight' : p.state === 'land' ? 'land' : '';
      if (cls !== o.cls) { o.e.className = 'tag ' + (o.cls = cls); if (p.fight) o.st.textContent = t.bite; }
      if (p.fight) o.fill.style.transform = `scaleX(${Math.max(0, p.fight.p).toFixed(3)})`;
    }
    if ((this.slow -= dt) > 0) return; this.slow = .25;
    const s = Math.max(0, Math.ceil(game.left)); this.$('time').textContent = game.phase === 'play' ? `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}` : t.next + ' ' + s;
    const boss = game.bossFight(), k = this.$('.king');
    k.classList.toggle('hot', !!game.boss);
    k.firstChild.textContent = boss ? t.bossTeam : t.boss;
    this.$('.king u').style.transform = `scaleX(${boss ? Math.max(0, boss.fight.p) : game.boss ? 1 : Math.min(1, game.likes / RULES.likesForBoss)})`;
    const top = game.ranking().slice(0, 3), key = top.map((p) => p.id + p.score).join();
    if (key !== this.rankKey) {
      this.rankKey = key;
      this.$('.rank').replaceChildren(...top.map((p) => { const li = el('', null, 'li'); li.append(avatar(p.user, p.color), el('nm', p.user.name), el('sc', p.score)); return li; }));
    }
  }
}
