import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { TANK, RULES } from '../config.js';
import { LAYER_CLEAR } from '../core/stage.js';
import { merge, paint } from '../core/textures.js';
import { SPECIES } from '../game/species.js';
import { fishGeometry, fishMaterial } from './fishModel.js';
import { bobberGeometry, tinted } from './tackle.js';
import { WATER } from './water.js';
import { clamp, lerp } from '../core/noise.js';

const L = TANK.water, SHOAL = 26, BEAMS = 420, N = RULES.maxPlayers;
const NAMES = ['position', 'normal', 'color', 'aTint'];
const rnd = (a, b) => a + Math.random() * (b - a);
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(0, 0, 0, 'YZX'), v = new THREE.Vector3(), a3 = new THREE.Vector3(), b3 = new THREE.Vector3(), s3 = new THREE.Vector3();
const BLUE = new THREE.Color(.9, 2.2, 5), GOLD = new THREE.Color(1, .72, .2);

function pufferGeometry() { // 单位半径小河豚，头朝 +Z
  const list = [
    paint(new THREE.SphereGeometry(1, 24, 18), 0xf0a93c),
    paint(new THREE.SphereGeometry(.985, 20, 12, 0, 6.283, 1.75, 1.4).scale(1.02, 1.03, 1.02), 0xfff3d6),
    paint(new THREE.TorusGeometry(.16, .06, 8, 14).scale(1, .75, 1).translate(0, -.12, .98), 0xd9703c),
    paint(new THREE.ConeGeometry(.34, .5, 4, 1).scale(1, 1, .25).rotateX(-Math.PI / 2).translate(0, .05, -1.15), 0xe08a2c),
  ];
  for (const x of [-1, 1]) {
    list.push(paint(new THREE.SphereGeometry(.24, 14, 10).translate(x * .52, .36, .74), 0xffffff, 0, .15), paint(new THREE.SphereGeometry(.14, 12, 8).translate(x * .57, .38, .90), 0x0a0a0c));
    list.push(paint(new THREE.SphereGeometry(.3, 10, 6).scale(1, .7, .22).rotateY(x * .5).translate(x * 1.1, 0, .1), 0xe08a2c));
  }
  for (let i = 0; i < 64; i++) { // 斐波那契分布的刺
    const y = 1 - (i + .5) / 32, r = Math.sqrt(1 - y * y), a = i * 2.39996; v.set(Math.cos(a) * r, y, Math.sin(a) * r);
    if (v.z > .72) continue;
    list.push(paint(new THREE.ConeGeometry(.05, .24, 5).translate(0, .1, 0).applyQuaternion(q.setFromUnitVectors(a3.set(0, 1, 0), v)).translate(v.x, v.y, v.z), i % 3 ? 0xc97a26 : 0x8f4f1c));
  }
  return merge(list, NAMES);
}
const cupGeometry = () => merge([
  paint(new THREE.CylinderGeometry(.34, .25, .55, 20, 1, true), 0xe9e2d2), paint(new THREE.TorusGeometry(.34, .03, 6, 20).rotateX(Math.PI / 2).translate(0, .27, 0), 0x3fb8ae),
  paint(new THREE.CylinderGeometry(.325, .30, .16, 20).translate(0, .06, 0), 0x3fb8ae, 0, .5),
], NAMES);

/** 礼物演出层：只读 game 状态作画，不改任何结算 */
export class Effects {
  constructor(scene, particles, water) {
    Object.assign(this, { P: particles, water, time: 0, arcs: [], nets: [], fuses: [], halos: [] });
    const inst = (g, mat, n) => { const im = new THREE.InstancedMesh(g, mat, n); im.count = 0; im.frustumCulled = false; scene.add(im); return im; };
    // 光束池：电弧、鱼王拉线、主线强化、镜漂虚线，一次绘制
    this.bp = new Float32Array(BEAMS * 6); this.bc = new Float32Array(BEAMS * 6);
    const g = this.bg = new LineSegmentsGeometry(); g.setPositions(this.bp); g.setColors(this.bc);
    this.beams = new LineSegments2(g, new LineMaterial({ linewidth: 3.2, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.beams.frustumCulled = false; this.beams.layers.set(LAYER_CLEAR); this.beams.renderOrder = 5; scene.add(this.beams);

    const solid = (o) => tinted(new THREE.MeshStandardMaterial({ roughness: .45, ...o }), true);
    this.puffers = inst(pufferGeometry(), solid({ roughness: .32 }), N * 2); this.puffers.castShadow = true;
    this.cups = inst(cupGeometry(), solid({ side: THREE.DoubleSide }), 3);
    this.ghosts = inst(bobberGeometry(), tinted(new THREE.MeshStandardMaterial({ roughness: .2, transparent: true, opacity: .5, side: THREE.DoubleSide }), true), N);
    for (let i = 0; i < N; i++) this.ghosts.setColorAt(i, new THREE.Color(1, 1, 1));

    // 观赏鱼群：独立网格，永远不进鱼群逻辑，因此不可能被钓到或计分
    const fg = fishGeometry(SPECIES.silver); this.swim = new THREE.InstancedBufferAttribute(new Float32Array(SHOAL * 4), 4); fg.setAttribute('aSwim', this.swim);
    this.shoal = inst(fg, fishMaterial('silver', SPECIES.silver), SHOAL);
    this.sf = Array.from({ length: SHOAL }, (_, i) => ({ p: new THREE.Vector3(rnd(-1, 1), 4, 0), d: new THREE.Vector3(1, 0, 0), ph: i * .9 })); this.sk = 0;

    // 圆形波纹面：投票声波圈、星光光晕、鱼王漩涡共用
    this.uR = Array.from({ length: 6 }, () => new THREE.Vector4()); this.uC = Array.from({ length: 6 }, () => new THREE.Vector4());
    this.rings = inst(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: WATER.uTime, uC: { value: this.uC } },
      vertexShader: 'varying vec2 v;flat varying int id;void main(){v=uv*2.-1.;id=gl_InstanceID;gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 v;flat varying int id;uniform vec4 uC[6];uniform float uTime;
      void main(){float r=length(v);if(r>1.)discard;vec4 c=uC[id];
        float w=pow(.5+.5*sin(r*16.-uTime*7.),5.)*(1.-r);gl_FragColor=vec4(c.rgb*(w*.8+exp(-r*5.)*.35)*c.a,1.);}`,
    }), 6);
    this.rings.layers.set(LAYER_CLEAR); this.rings.renderOrder = 3;
  }

  // —— 由 game 触发的一次性演出 ——
  arc(p) { this.arcs.push({ r: p.rig, t: 0 }); }
  net(p, h) { this.nets.push({ r: p.rig, from: h?.rig, t: 0 }); }
  fuse(r) { this.fuses.push({ r, t: 0 }); }
  halo(s) { this.halos.push({ x: s.x, z: s.z, t: 0 }); }
  trail(p) { if (Math.random() < .6) this.P.emit(p.x, p.y, p.z, rnd(-.3, .3), rnd(-.2, .4), 0, 1, .75, .3, -.13); }
  twinkle(p, dt) { if (Math.random() < dt * 16) this.P.emit(p.x + rnd(-.25, .25), p.y - .2 + rnd(-.2, .2), p.z + .1, rnd(-.3, .3), rnd(.3, .9), 0, 1, .8, .35, -rnd(.09, .17)); }
  bubble(p) { this.P.bubble(p.x, p.y, p.z, rnd(-.2, .2), rnd(.9, 1.5), rnd(.06, .11)); }
  burst(p) { this.P.sparkle(p, GOLD, 70); }
  scales(p) { for (let i = 0; i < 34; i++) this.P.emit(p.x + rnd(-1.6, 1.6), p.y + rnd(-.3, .7), p.z + rnd(0, 1), rnd(-.4, .4), rnd(.2, 1.1), 0, 1, .7, .2, -rnd(.12, .26)); }
  wake(f) { this.P.bubble(f.pos.x + rnd(-.4, .4), f.pos.y + rnd(-.4, .4), f.pos.z, -f.vel.x * .2, rnd(.5, 1.2), rnd(.08, .2)); }
  vortex(t) { for (let i = 0; i < 3; i++) { const a = t * 9 + i * 2.1, r = 2.3 - t * .9; this.P.emit(Math.cos(a) * r, 1.4 + t * 2.4 + rnd(-.4, .4), .4 + Math.sin(a) * r * .5, -Math.sin(a) * 1.6, rnd(1.2, 2.2), Math.cos(a) * .8, 1, .72, .22, -rnd(.12, .24)); } }

  // —— 立即模式光束 ——
  seg(a, b, c, k = 1) {
    if (this.bn >= BEAMS) return; const o = this.bn++ * 6;
    a.toArray(this.bp, o); b.toArray(this.bp, o + 3);
    for (const e of [0, 3]) { this.bc[o + e] = c.r * k; this.bc[o + e + 1] = c.g * k; this.bc[o + e + 2] = c.b * k; }
  }
  beam(a, b, c, k, { n = 10, jit = 0, sag = 0, dash = false, u0 = 0, u1 = 1 } = {}) {
    for (let i = 0; i <= n; i++) {
      const u = lerp(u0, u1, i / n), e = Math.sin(u * Math.PI);
      b3.lerpVectors(a, b, u); b3.y -= e * sag; b3.x += (Math.random() - .5) * jit * e; b3.y += (Math.random() - .5) * jit * e;
      if (i && !(dash && i % 2)) this.seg(a3, b3, c, k); a3.copy(b3);
    }
  }

  update(dt, G) {
    this.time += dt; this.bn = 0; const T = this.time, P = this.P;
    // 主线与辅助线加粗
    for (const p of G.players.values()) {
      const r = p.rig; if (!r.hl || r.show < .9 || p.state === 'cast' || p.state === 'enter') continue;
      const c = r.warn > .05 ? this.warnC(r) : r.color;
      this.beam(r.tip, r.taut ? r.hook : r.bob, c, r.lit ? 1.6 : r.hl === 2 ? .55 : .18, { n: 8, sag: r.taut ? 0 : .5 });
    }
    // 电弧：0.4 秒从竿尖抵达卷线轮，再闪一下
    this.arcs = this.arcs.filter((e) => (e.t += dt) < .8); for (const { r, t } of this.arcs) {
      const k = clamp(t / .4), f = t < .4 ? 1 : 1 - (t - .4) / .4;
      v.copy(r.base).lerp(r.tip, .16);
      for (let j = 0; j < 2; j++) { this.beam(r.hook, r.tip, BLUE, f, { n: 14, jit: .34, u1: clamp(k * 1.6) }); if (k > .55) this.beam(r.tip, v, BLUE, f, { n: 8, jit: .22, u1: clamp((k - .55) / .45) }); }
      if (t > .38 && t < .6) P.emit(v.x, v.y, v.z, rnd(-2, 2), rnd(0, 3), rnd(0, 2), .5, .8, 1, -.2);
    }
    // 抄网：队友竿尖甩来的网线 + 上浮气泡
    this.nets = this.nets.filter((e) => (e.t += dt) < .8); for (const { r, from, t } of this.nets) {
      const c = from?.color || GOLD, k = 1 - t / .8; if (from) this.beam(from.tip, r.hook, c, k * 1.4, { n: 12, sag: -.6 });
      for (let i = 0; i < 12; i++) { const w = i / 12 * 6.283, w2 = w + .523; this.seg(v.set(Math.cos(w) * .75, -.35, Math.sin(w) * .4).add(r.hook), s3.set(Math.cos(w2) * .75, -.35, Math.sin(w2) * .4).add(r.hook), c, k * 2); if (i % 2) this.seg(v, s3.copy(r.hook).setY(r.hook.y - 1.1), c, k); }
    }
    // 星光饵咬钩：整条线像导火索一样燃上去
    this.fuses = this.fuses.filter((e) => (e.t += dt) < .7); for (const { r, t } of this.fuses) { v.lerpVectors(r.hook, r.tip, t / .7); this.beam(r.hook, r.tip, GOLD, 2.4, { n: 8, u1: t / .7 }); for (let i = 0; i < 2; i++) P.emit(v.x, v.y, v.z, rnd(-1, 1), rnd(-.5, 1.5), rnd(-1, 1), 1, .75, .3, -.18); }

    let rn = 0; const ring = (x, y, z, size, c, k, flat) => { if (rn >= 6) return; m4.compose(v.set(x, y, z), q.setFromEuler(eu.set(flat ? -Math.PI / 2 : 0, 0, 0)), s3.setScalar(size)); this.rings.setMatrixAt(rn, m4); this.uC[rn++].set(c[0], c[1], c[2], k); };
    this.halos = this.halos.filter((e) => (e.t += dt) < 1.2); for (const h of this.halos) ring(h.x, L + .03, h.z, 1 + h.t * 3, [1, .7, .25], (1 - h.t / 1.2) * 1.6, true);

    this.drawNests(dt, G); this.drawMirrors(G); this.drawPuffers(dt, G);

    // 鱼王：每位出力的人一条光线；失败时先松线
    const K = G.king; if (K) {
      const open = K.core.state === 'open', win = K.core.state === 'win';
      if (K.t < 2.2) ring(K.fish.pos.x, 2.4, .3, 5.5 * ease(K.t), [1, .62, .18], 1.3 * (1 - K.t / 2.2), false);
      if (open || (win && K.end < 1.4) || (!win && K.end < .4)) {
        K.fish.mouth(b3); const mouth = this.km ||= new THREE.Vector3(); mouth.copy(b3); let i = 0;
        for (const u of K.core.pullers.values()) {
          const p = K.seat.get(u.id), from = (this.kf ||= new THREE.Vector3());
          if (p?.rig.show > .5) from.copy(p.rig.tip); else from.set((i % 5 - 2) * 1.7, TANK.h, TANK.d / 2); i++;
          this.beam(from, mouth, p?.rig.color || GOLD, win ? 2.2 : 1.1 + Math.sin(T * 9 + i) * .3, { n: 10, sag: open || win ? 0 : K.end * 4 });
        }
      }
    }

    // 点歌台：两圈声波按票数变化，然后鱼群成形
    if (G.vote) { const l = G.vote.count(-1), r = G.vote.count(1), k = ease((8 - G.vote.left) / .8), s = 1 + l + r; ring(-2.4, 4.6, 1.2, 1.7 + 2.6 * l / s, [1, .35, .6], k * (.5 + l / s), false); ring(2.4, 4.6, 1.2, 1.7 + 2.6 * r / s, [.25, .8, 1], k * (.5 + r / s), false); }
    this.rings.count = rn; this.rings.instanceMatrix.needsUpdate = true;
    this.drawShoal(dt, G);

    // 提交光束
    this.bp.fill(-50, this.bn * 6); const A = this.bg.attributes.instanceStart.data, C = this.bg.attributes.instanceColorStart.data;
    A.array.set(this.bp); A.needsUpdate = true; C.array.set(this.bc); C.needsUpdate = true; this.bg.instanceCount = Math.max(1, this.bn);
  }
  warnC(r) { return (this._wc ||= new THREE.Color()).copy(r.color).lerp(this._red ||= new THREE.Color(2, .25, .1), r.warn); }

  drawNests(dt, G) { // 0–0.35 倾杯落饵，0.35–1.1 杯底弹开，之后稀疏气泡斜线指向鱼群去向
    let n = 0;
    for (const e of G.nests) {
      const x = RULES.zones[e.zone + 1], t = e.age, k = ease(t / .3) * (1 - ease((t - 1.1) / .4));
      if (k > .01 && n < 3) { m4.compose(v.set(x, L + .75 - ease((t - .35) / .5) * .5, 1.3), q.setFromEuler(eu.set(0, 0, -ease(t / .35) * 1.9)), s3.setScalar(k * 1.3)); this.cups.setMatrixAt(n++, m4); }
      if (t < .4 && Math.random() < dt * 24) P0(this.P, x);
      const rate = t < 1.1 ? 90 : 46;
      if (t > .3 && Math.random() < dt * rate) { const u = Math.random(), d = e.n ? e.dir : 0; this.P.bubble(x - d * 1.1 + d * u * 2.2 + rnd(-.15, .15) + (d ? 0 : rnd(-.9, .9)), 2.2 + u * 2.6, 1.3 + rnd(-.4, .4), d * 1.1, rnd(.7, 1.3), rnd(.12, .27), [.7, 1.5, 1.35]); }
    }
    this.cups.count = n; this.cups.instanceMatrix.needsUpdate = true;
  }

  drawMirrors(G) {
    let n = 0;
    for (const p of G.players.values()) {
      const m = p.mirror; if (!m || !p.spot) continue;
      const k = ease(m.age / .5) * clamp(m.left / .4), e = ease((m.age - .5) / .7), at = (this._m ||= new THREE.Vector3());
      if (m.used) at.copy(m.pos); else at.lerpVectors(p.spot, m.pos, e);
      const knock = m.knock > 0 ? Math.sin((1 - m.knock / .9) * Math.PI) * 1.7 : 0;
      m4.compose(v.set(at.x, L - .12 + Math.sin(this.time * 1.7) * .03 - Math.abs(knock) * .05, at.z), q.setFromEuler(eu.set(0, 0, knock + (1 - ease(m.age / .5)) * 3.14)), s3.setScalar(1.25 * k));
      this.ghosts.setMatrixAt(n, m4); this.ghosts.setColorAt(n++, p.rig.color);
      at.y = L + .05; (this._m2 ||= new THREE.Vector3()).copy(p.rig.taut ? p.spot : p.rig.bob).setY(L + .05); this.beam(this._m2, at, p.rig.color, .8 * k, { n: 17, dash: true, sag: -.25 });
    }
    this.ghosts.count = n; this.ghosts.instanceMatrix.needsUpdate = this.ghosts.instanceColor.needsUpdate = true;
  }

  drawPuffers(dt, G) {
    let n = 0; const seat = new Map();
    for (const p of G.players.values()) p.rig.press = 0;
    for (const g of G.guards) {
      const r = g.target.rig, i = seat.get(r) || 0; seat.set(r, i + 1); if (n >= N * 2) break;
      const home = v.copy(r.base).lerp(r.tip, .2), t = g.t; home.x += .32 + i * .3; home.z += .3; let s = .24 + Math.sin(this.time * 2.4 + i) * .012, roll = Math.sin(this.time * 2) * .1, yaw = 0;
      if (g.st === 'save') { // 吸气 → 撑成球压线 → 回弹 → 放气飞走
        const mid = b3.lerpVectors(r.tip, r.hook, .5); mid.y = Math.max(mid.y, TANK.h + .5);
        const go = ease(t / .3), out = clamp((t - 1.2) / .6);
        home.lerp(mid, go); s = t < .25 ? .22 : lerp(.22, .85, ease((t - .25) / .35)) + (t > .6 ? Math.sin((t - .6) * 22) * .1 * Math.exp(-(t - .6) * 5) : 0);
        r.press = ease((t - .25) / .35) * (1 - ease((t - .75) / .45));
        if (out > 0) { s = lerp(.85, .16, ease(out)); home.x += Math.sin(out * 9) * out * 1.2; home.y += out * 3.4; roll = out * 14; if (Math.random() < dt * 60) this.P.emit(home.x, home.y, home.z, rnd(-1, 1), -1, 0, 1, .85, .6, -.13); }
        if (!g.heart && t > 1.25) { g.heart = true; for (let j = 0; j < 30; j++) { const a = j / 30 * 6.283, hx = Math.pow(Math.sin(a), 3) * .95, hy = (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 17; this.P.emit(mid.x + hx, mid.y + hy, mid.z + .5, hx * .15, .95 + hy * .15, 0, 1, .42, .5, -.26); } }
      } else if (g.st === 'bye') { const o = clamp(t / 1.2); s = lerp(.5, .1, o) * ease(t / .15); home.y += o * 4; home.x += Math.sin(o * 11) * o; roll = o * 12; }
      m4.compose(home, q.setFromEuler(eu.set(0, yaw, roll)), s3.setScalar(Math.max(.001, s) * r.show)); this.puffers.setMatrixAt(n++, m4);
    }
    this.puffers.count = n; this.puffers.instanceMatrix.needsUpdate = true;
  }

  drawShoal(dt, G) {
    const on = G.vote || G.parade; this.sk = clamp(this.sk + (on ? dt : -dt * 1.5)); this.shoal.count = this.sk > .01 ? SHOAL : 0; if (!this.shoal.count) return;
    const T = this.time, D = G.parade?.dir || 1, pt = G.parade?.t ?? 0;
    this.sf.forEach((f, i) => {
      if (!G.parade) { const a = T * .9 + i / SHOAL * 6.283; v.set(Math.cos(a) * 1.5, 4.6 + Math.sin(a * 2 + i) * .35 + Math.sin(a) * .5, 1.4 + Math.sin(a) * .6); }
      else if (pt < 3) { // 箭头：前 14 条组成两翼，其余是箭杆
        const c = lerp(-1.4, 1.6, pt / 3); if (i < 14) { const k = Math.floor(i / 2), s = i % 2 ? 1 : -1; v.set(c + 1.9 - k * .34, 4.6 + s * k * .36, 1.9); } else v.set(c + 1.3 - (i - 14) * .30, 4.6 + (i % 2 ? .15 : -.15), 1.9); v.x *= D;
      } else { const u = pt - 3, x = 3.4 - i * .28 + (u - 2) * .5; v.set(Math.max(-4, Math.min(4.1, x)) * D, 4.6 + Math.sin(x * 1.5 - u * 3) * 1.05, 1.6); }
      const ox = f.p.x, oy = f.p.y, oz = f.p.z; f.p.lerp(v, 1 - Math.exp(-dt * 3.4));
      if (G.parade) a3.set(D, clamp((f.p.y - oy) / (dt || 1) * .25, -.6, .6), 0); else a3.set(f.p.x - ox, f.p.y - oy, f.p.z - oz); if (a3.lengthSq() > 1e-8) f.d.lerp(a3.normalize(), 1 - Math.exp(-dt * 7)); f.ph += dt * 13;
      m4.compose(f.p, q.setFromEuler(eu.set(0, Math.atan2(-f.d.z, f.d.x), Math.asin(clamp(f.d.y, -.9, .9)))), s3.setScalar(.8 * ease(this.sk))); this.shoal.setMatrixAt(i, m4); this.swim.setXYZW(i, f.ph, .06, 0, 1.3);
    });
    this.shoal.instanceMatrix.needsUpdate = this.swim.needsUpdate = true;
  }
}
const P0 = (P, x) => P.emit(x + rnd(-.1, .3), L + .5, 1.3, rnd(-.2, .4), .4, 0, 1, .55, .3, .16);
